package fr.buildevstudios.mod.kingdoms.server;

import fr.buildevstudios.mod.BuildevMod;
import fr.buildevstudios.mod.kingdoms.KingdomsData;
import fr.buildevstudios.mod.kingdoms.KingdomsData.Action;
import fr.buildevstudios.mod.kingdoms.KingdomsNetwork;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerPlayer;
import net.neoforged.neoforge.common.NeoForge;
import net.neoforged.neoforge.event.server.ServerStartedEvent;
import net.neoforged.neoforge.event.tick.ServerTickEvent;
import net.neoforged.neoforge.network.PacketDistributor;
import net.neoforged.neoforge.network.handling.IPayloadContext;
import org.jspecify.annotations.Nullable;

/** Côté serveur : répond aux demandes de l'interface des royaumes. */
public final class KingdomsService {
    private KingdomsService() {}

    private static @Nullable KingdomsSettings settings;
    private static @Nullable KingdomsProvider provider;
    private static final Map<UUID, Long> lastRequest = new HashMap<>();
    private static final Map<UUID, Long> lastAction = new HashMap<>();
    private static final List<Delayed> delayed = new ArrayList<>();

    private record Delayed(long tick, Runnable task) {}

    /** À appeler au démarrage du mod, sur un serveur dédié. */
    public static void init() {
        settings = KingdomsSettings.load();
        if (!settings.enabled()) return;
        // Le fournisseur est choisi quand le serveur a démarré : les plugins Bukkit sont alors chargés.
        NeoForge.EVENT_BUS.addListener(ServerStartedEvent.class, e -> provider = chooseProvider(settings));
        NeoForge.EVENT_BUS.addListener(ServerTickEvent.Post.class, e -> runDelayed(e.getServer()));
    }

    private static @Nullable KingdomsProvider chooseProvider(KingdomsSettings s) {
        KingdomsProvider p = switch (s.provider()) {
            case "demo" -> new DemoProvider();
            case "none" -> null;
            default -> TownyProvider.create(s);
        };
        if (p == null && "towny".equals(s.provider())) BuildevMod.LOGGER.warn("provider=towny mais Towny est introuvable");
        BuildevMod.LOGGER.info("Interface des royaumes : {}", p == null ? "aucun système de royaumes détecté" : p.name());
        return p;
    }

    private static void runDelayed(MinecraftServer server) {
        long now = server.getTickCount();
        for (Iterator<Delayed> it = delayed.iterator(); it.hasNext(); ) {
            Delayed d = it.next();
            if (d.tick() <= now) {
                it.remove();
                d.task().run();
            }
        }
    }

    private static boolean throttled(Map<UUID, Long> map, UUID id, long minMs) {
        long now = System.currentTimeMillis();
        Long last = map.get(id);
        if (last != null && now - last < minMs) return true;
        map.put(id, now);
        return false;
    }

    private static void sendSnapshot(ServerPlayer player) {
        KingdomsData.Snapshot snapshot;
        if (settings == null || !settings.enabled()) {
            snapshot = new KingdomsData.Snapshot();
            snapshot.message = "L'interface des royaumes est désactivée sur ce serveur.";
        } else if (provider == null) {
            snapshot = new KingdomsData.Snapshot();
            snapshot.message = "Aucun système de royaumes n'est installé sur ce serveur.";
        } else {
            try {
                snapshot = provider.snapshot(player);
            } catch (RuntimeException e) {
                BuildevMod.LOGGER.error("Lecture des royaumes impossible", e);
                snapshot = new KingdomsData.Snapshot();
                snapshot.message = "Les royaumes sont momentanément indisponibles.";
            }
        }
        PacketDistributor.sendToPlayer(player, new KingdomsNetwork.SnapshotPayload(KingdomsData.GSON.toJson(snapshot)));
    }

    public static void handleRequest(KingdomsNetwork.Request request, IPayloadContext context) {
        context.enqueueWork(() -> {
            if (!(context.player() instanceof ServerPlayer player)) return;
            if (throttled(lastRequest, player.getUUID(), 250)) return;
            sendSnapshot(player);
        });
    }

    public static void handleAction(KingdomsNetwork.ActionPayload payload, IPayloadContext context) {
        context.enqueueWork(() -> {
            if (!(context.player() instanceof ServerPlayer player)) return;
            if (throttled(lastAction, player.getUUID(), 600)) {
                reply(player, false, "Doucement : une action à la fois.");
                return;
            }
            Action action;
            try {
                action = Action.valueOf(payload.action().toUpperCase(Locale.ROOT));
            } catch (IllegalArgumentException e) {
                return;
            }
            boolean needsName = action != Action.TOWN_LEAVE && action != Action.NATION_LEAVE;
            String target = payload.target().trim();
            if (needsName && !KingdomsData.isValidName(target)) {
                reply(player, false, "Nom invalide : lettres, chiffres, _ et - uniquement (40 caractères max).");
                return;
            }
            if (provider == null) {
                reply(player, false, "Aucun système de royaumes n'est installé sur ce serveur.");
                return;
            }
            KingdomsProvider.Result result;
            try {
                result = provider.perform(player, action, needsName ? target : "");
            } catch (RuntimeException e) {
                BuildevMod.LOGGER.error("Action {} impossible pour {}", action, player.getGameProfile().name(), e);
                result = new KingdomsProvider.Result(false, "Une erreur est survenue.");
            }
            reply(player, result.ok(), result.message());
            // Les plugins appliquent parfois les changements un peu plus tard : on renvoie les données à jour.
            long at = player.level().getServer().getTickCount() + 10;
            delayed.add(new Delayed(at, () -> {
                if (!player.hasDisconnected()) sendSnapshot(player);
            }));
        });
    }

    private static void reply(ServerPlayer player, boolean ok, String message) {
        PacketDistributor.sendToPlayer(player, new KingdomsNetwork.ResultPayload(ok, message));
    }
}
