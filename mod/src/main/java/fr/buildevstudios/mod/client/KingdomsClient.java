package fr.buildevstudios.mod.client;

import com.mojang.blaze3d.platform.InputConstants;
import fr.buildevstudios.mod.BuildevMod;
import fr.buildevstudios.mod.client.screen.KingdomsScreen;
import fr.buildevstudios.mod.kingdoms.KingdomsData;
import fr.buildevstudios.mod.kingdoms.KingdomsNetwork;
import java.util.ArrayDeque;
import java.util.Deque;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.commands.Commands;
import net.minecraft.resources.Identifier;
import net.minecraft.util.Util;
import net.neoforged.bus.api.IEventBus;
import net.neoforged.neoforge.client.event.ClientChatReceivedEvent;
import net.neoforged.neoforge.client.event.ClientTickEvent;
import net.neoforged.neoforge.client.event.RegisterClientCommandsEvent;
import net.neoforged.neoforge.client.event.RegisterKeyMappingsEvent;
import net.neoforged.neoforge.client.network.ClientPacketDistributor;
import net.neoforged.neoforge.common.NeoForge;
import net.neoforged.neoforge.network.handling.IPayloadContext;
import org.jspecify.annotations.Nullable;

/**
 * Côté joueur de l'interface des royaumes : ouverture (/royaumes, /villes, touche K),
 * échanges avec le serveur, notifications.
 */
public final class KingdomsClient {
    private KingdomsClient() {}

    public static final KeyMapping.Category CATEGORY = new KeyMapping.Category(Identifier.fromNamespaceAndPath(BuildevMod.MOD_ID, "buildev"));
    public static final KeyMapping OPEN_KEY = new KeyMapping("key.buildev.kingdoms", InputConstants.KEY_K, CATEGORY);

    private static KingdomsData.@Nullable Snapshot snapshot;
    private static long snapshotAt;
    private static KingdomsScreen.@Nullable Tab pendingOpen;
    /** Messages du serveur (Towny…) reçus juste après une action : affichés dans l'interface. */
    private static long captureChatUntil;

    public record Toast(String text, boolean ok, long at) {}

    private static final Deque<Toast> toasts = new ArrayDeque<>();

    public static void register(IEventBus modBus) {
        modBus.addListener(RegisterKeyMappingsEvent.class, e -> {
            e.registerCategory(CATEGORY);
            e.register(OPEN_KEY);
        });
        NeoForge.EVENT_BUS.addListener(RegisterClientCommandsEvent.class, e -> {
            e.getDispatcher().register(Commands.literal("royaumes").executes(c -> {
                pendingOpen = KingdomsScreen.Tab.NATIONS;
                return 1;
            }));
            e.getDispatcher().register(Commands.literal("villes").executes(c -> {
                pendingOpen = KingdomsScreen.Tab.TOWNS;
                return 1;
            }));
        });
        NeoForge.EVENT_BUS.addListener(ClientTickEvent.Post.class, e -> tick());
        NeoForge.EVENT_BUS.addListener(ClientChatReceivedEvent.System.class, e -> {
            if (Util.getMillis() < captureChatUntil && Minecraft.getInstance().screen instanceof KingdomsScreen) {
                String text = e.getMessage().getString().replaceAll("§.", "").trim();
                if (!text.isEmpty()) toast(text, true);
            }
        });
    }

    private static void tick() {
        Minecraft mc = Minecraft.getInstance();
        // Ouverture différée : la commande est tapée dans le chat, qui se ferme juste après.
        if (pendingOpen != null && mc.player != null) {
            KingdomsScreen.Tab tab = pendingOpen;
            pendingOpen = null;
            open(tab);
        }
        while (OPEN_KEY.consumeClick()) {
            if (mc.screen == null && mc.player != null) open(KingdomsScreen.Tab.HOME);
        }
    }

    public static void open(KingdomsScreen.Tab tab) {
        Minecraft.getInstance().setScreen(new KingdomsScreen(tab));
        requestSnapshot();
    }

    public static void requestSnapshot() {
        if (Minecraft.getInstance().getConnection() == null) return;
        try {
            ClientPacketDistributor.sendToServer(new KingdomsNetwork.Request());
        } catch (RuntimeException e) {
            // Le serveur n'a pas le mod : l'interface l'indiquera.
            KingdomsData.Snapshot s = new KingdomsData.Snapshot();
            s.message = "Ce serveur ne propose pas l'interface des royaumes.";
            snapshot = s;
            snapshotAt = Util.getMillis();
        }
    }

    public static void sendAction(KingdomsData.Action action, String target) {
        captureChatUntil = Util.getMillis() + 4000;
        ClientPacketDistributor.sendToServer(new KingdomsNetwork.ActionPayload(action.name(), target));
    }

    public static KingdomsData.@Nullable Snapshot snapshot() {
        return snapshot;
    }

    /** Moment de réception du dernier instantané (pour animer les mises à jour). */
    public static long snapshotAt() {
        return snapshotAt;
    }

    public static void toast(String text, boolean ok) {
        toasts.addLast(new Toast(text, ok, Util.getMillis()));
        while (toasts.size() > 3) toasts.removeFirst();
    }

    public static Deque<Toast> toasts() {
        return toasts;
    }

    // --- Réception des messages du serveur ---

    public static void handleSnapshot(KingdomsNetwork.SnapshotPayload payload, IPayloadContext context) {
        context.enqueueWork(() -> {
            try {
                snapshot = KingdomsData.GSON.fromJson(payload.json(), KingdomsData.Snapshot.class);
            } catch (RuntimeException e) {
                BuildevMod.LOGGER.warn("Données des royaumes illisibles", e);
                return;
            }
            snapshotAt = Util.getMillis();
        });
    }

    public static void handleResult(KingdomsNetwork.ResultPayload payload, IPayloadContext context) {
        context.enqueueWork(() -> {
            if (!payload.message().isEmpty()) toast(payload.message(), payload.ok());
        });
    }
}
