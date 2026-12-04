package fr.buildevstudios.mod.kingdoms;

import fr.buildevstudios.mod.BuildevMod;
import java.nio.charset.StandardCharsets;
import net.minecraft.network.FriendlyByteBuf;
import net.minecraft.network.codec.StreamCodec;
import net.minecraft.network.protocol.common.custom.CustomPacketPayload;
import net.minecraft.resources.Identifier;

/** Messages réseau de l'interface des royaumes. */
public final class KingdomsNetwork {
    private KingdomsNetwork() {}

    private static final int MAX_JSON = 1 << 20; // 1 Mo

    private static Identifier id(String path) {
        return Identifier.fromNamespaceAndPath(BuildevMod.MOD_ID, path);
    }

    private static String readString(FriendlyByteBuf buf, int max) {
        return new String(buf.readByteArray(max), StandardCharsets.UTF_8);
    }

    private static void writeString(FriendlyByteBuf buf, String s) {
        buf.writeByteArray(s.getBytes(StandardCharsets.UTF_8));
    }

    /** Joueur → serveur : « envoie-moi les données des royaumes ». */
    public record Request() implements CustomPacketPayload {
        public static final Type<Request> TYPE = new Type<>(id("kingdoms_request"));
        public static final StreamCodec<FriendlyByteBuf, Request> CODEC = StreamCodec.unit(new Request());

        @Override
        public Type<Request> type() {
            return TYPE;
        }
    }

    /** Serveur → joueur : instantané JSON des royaumes et des villes. */
    public record SnapshotPayload(String json) implements CustomPacketPayload {
        public static final Type<SnapshotPayload> TYPE = new Type<>(id("kingdoms_snapshot"));
        public static final StreamCodec<FriendlyByteBuf, SnapshotPayload> CODEC =
                StreamCodec.of((buf, p) -> writeString(buf, p.json), buf -> new SnapshotPayload(readString(buf, MAX_JSON)));

        @Override
        public Type<SnapshotPayload> type() {
            return TYPE;
        }
    }

    /** Joueur → serveur : action (rejoindre une ville, se téléporter…). */
    public record ActionPayload(String action, String target) implements CustomPacketPayload {
        public static final Type<ActionPayload> TYPE = new Type<>(id("kingdoms_action"));
        public static final StreamCodec<FriendlyByteBuf, ActionPayload> CODEC = StreamCodec.of(
                (buf, p) -> {
                    buf.writeUtf(p.action, 64);
                    buf.writeUtf(p.target, 64);
                },
                buf -> new ActionPayload(buf.readUtf(64), buf.readUtf(64)));

        @Override
        public Type<ActionPayload> type() {
            return TYPE;
        }
    }

    /** Serveur → joueur : résultat d'une action. */
    public record ResultPayload(boolean ok, String message) implements CustomPacketPayload {
        public static final Type<ResultPayload> TYPE = new Type<>(id("kingdoms_result"));
        public static final StreamCodec<FriendlyByteBuf, ResultPayload> CODEC = StreamCodec.of(
                (buf, p) -> {
                    buf.writeBoolean(p.ok);
                    buf.writeUtf(p.message, 512);
                },
                buf -> new ResultPayload(buf.readBoolean(), buf.readUtf(512)));

        @Override
        public Type<ResultPayload> type() {
            return TYPE;
        }
    }
}
