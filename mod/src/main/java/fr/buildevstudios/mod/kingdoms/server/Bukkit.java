package fr.buildevstudios.mod.kingdoms.server;

import fr.buildevstudios.mod.BuildevMod;
import java.util.UUID;
import net.minecraft.server.level.ServerPlayer;
import org.jspecify.annotations.Nullable;

/** Accès à Bukkit (présent sur Arclight) par réflexion. */
final class Bukkit {
    private Bukkit() {}

    private static @Nullable Class<?> bukkit() {
        return Reflect.findClass("org.bukkit.Bukkit");
    }

    static boolean present() {
        return bukkit() != null;
    }

    /** Plugin Bukkit activé portant ce nom, ou null. */
    static @Nullable Object plugin(String name) {
        Object manager = Reflect.call(bukkit(), "getPluginManager");
        Object plugin = Reflect.call(manager, "getPlugin", name);
        return plugin != null && Reflect.bool(plugin, "isEnabled") ? plugin : null;
    }

    static @Nullable Object player(UUID uuid) {
        return Reflect.call(bukkit(), "getPlayer", uuid);
    }

    /**
     * Exécute une commande au nom du joueur, comme s'il l'avait tapée :
     * les permissions, coûts et règles du plugin s'appliquent normalement.
     */
    static boolean runAsPlayer(ServerPlayer player, String command) {
        Object bukkitPlayer = player(player.getUUID());
        if (bukkitPlayer != null) {
            Object done = Reflect.call(bukkit(), "dispatchCommand", bukkitPlayer, command);
            if (done instanceof Boolean b) return b;
        }
        // Sans Bukkit : commande Minecraft classique.
        try {
            player.level().getServer().getCommands().performPrefixedCommand(player.createCommandSourceStack(), command);
            return true;
        } catch (RuntimeException e) {
            BuildevMod.LOGGER.warn("Commande « {} » impossible pour {}", command, player.getGameProfile().name(), e);
            return false;
        }
    }
}
