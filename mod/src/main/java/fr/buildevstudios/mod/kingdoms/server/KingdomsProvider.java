package fr.buildevstudios.mod.kingdoms.server;

import fr.buildevstudios.mod.kingdoms.KingdomsData;
import net.minecraft.server.level.ServerPlayer;

/** Source des données de royaumes (Towny, démo…). Appelée sur le fil principal du serveur. */
public interface KingdomsProvider {
    String name();

    KingdomsData.Snapshot snapshot(ServerPlayer player);

    Result perform(ServerPlayer player, KingdomsData.Action action, String target);

    record Result(boolean ok, String message) {}
}
