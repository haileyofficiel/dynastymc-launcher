package fr.buildevstudios.mod;

import fr.buildevstudios.mod.kingdoms.KingdomsNetwork;
import fr.buildevstudios.mod.kingdoms.server.KingdomsService;
import fr.buildevstudios.mod.server.ServerSettings;
import fr.buildevstudios.mod.server.StatsHttpServer;
import net.minecraft.network.FriendlyByteBuf;
import net.minecraft.network.codec.StreamCodec;
import net.minecraft.network.protocol.common.custom.CustomPacketPayload;
import net.minecraft.resources.Identifier;
import net.neoforged.api.distmarker.Dist;
import net.neoforged.bus.api.IEventBus;
import net.neoforged.fml.common.Mod;
import net.neoforged.neoforge.common.NeoForge;
import net.neoforged.neoforge.event.server.ServerStartedEvent;
import net.neoforged.neoforge.event.server.ServerStoppingEvent;
import net.neoforged.neoforge.network.event.RegisterPayloadHandlersEvent;
import net.neoforged.neoforge.network.registration.PayloadRegistrar;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Mod commun aux serveurs Buildev Studios.
 *
 * <ul>
 *   <li>Côté serveur : exige que les joueurs aient ce mod (donc qu'ils passent par le launcher)
 *       et publie les statistiques des joueurs pour le launcher.</li>
 *   <li>Côté joueur : voir {@link fr.buildevstudios.mod.client.BuildevClient}.</li>
 * </ul>
 */
@Mod(BuildevMod.MOD_ID)
public final class BuildevMod {
    public static final String MOD_ID = "buildev";
    public static final Logger LOGGER = LoggerFactory.getLogger("Buildev");

    /** Canal réseau vide : sa seule présence prouve que le joueur a le mod. */
    public record HelloPayload() implements CustomPacketPayload {
        public static final Type<HelloPayload> TYPE = new Type<>(Identifier.fromNamespaceAndPath(MOD_ID, "hello"));
        public static final StreamCodec<FriendlyByteBuf, HelloPayload> CODEC = StreamCodec.unit(new HelloPayload());

        @Override
        public Type<HelloPayload> type() {
            return TYPE;
        }
    }

    public BuildevMod(IEventBus modBus, Dist dist) {
        ServerSettings settings = dist.isDedicatedServer() ? ServerSettings.load() : null;
        // Sur le serveur, le canal est obligatoire (sauf si désactivé) : un joueur sans le mod est refusé.
        // Chez le joueur, il est optionnel pour ne pas bloquer la connexion à un serveur sans le mod.
        boolean required = settings != null && settings.requireMod();

        modBus.addListener(RegisterPayloadHandlersEvent.class, event -> {
            PayloadRegistrar registrar = event.registrar("1");
            if (!required) registrar = registrar.optional();
            registrar.configurationToClient(HelloPayload.TYPE, HelloPayload.CODEC, (payload, context) -> {});
            // Interface des royaumes. Les gestionnaires côté joueur sont des lambdas : la classe cliente
            // n'est chargée qu'à la réception, jamais sur un serveur dédié.
            registrar.playToServer(KingdomsNetwork.Request.TYPE, KingdomsNetwork.Request.CODEC, KingdomsService::handleRequest);
            registrar.playToServer(KingdomsNetwork.ActionPayload.TYPE, KingdomsNetwork.ActionPayload.CODEC, KingdomsService::handleAction);
            registrar.playToClient(KingdomsNetwork.SnapshotPayload.TYPE, KingdomsNetwork.SnapshotPayload.CODEC,
                    (payload, context) -> fr.buildevstudios.mod.client.KingdomsClient.handleSnapshot(payload, context));
            registrar.playToClient(KingdomsNetwork.ResultPayload.TYPE, KingdomsNetwork.ResultPayload.CODEC,
                    (payload, context) -> fr.buildevstudios.mod.client.KingdomsClient.handleResult(payload, context));
        });

        if (dist.isDedicatedServer()) KingdomsService.init();

        if (settings != null && settings.statsEnabled()) {
            StatsHttpServer stats = new StatsHttpServer(settings);
            NeoForge.EVENT_BUS.addListener(ServerStartedEvent.class, event -> stats.start(event.getServer()));
            NeoForge.EVENT_BUS.addListener(ServerStoppingEvent.class, event -> stats.stop());
        }
    }
}
