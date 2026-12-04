package fr.buildevstudios.mod.kingdoms.server;

import fr.buildevstudios.mod.BuildevMod;
import fr.buildevstudios.mod.kingdoms.KingdomsData.Action;
import java.io.IOException;
import java.io.Reader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.EnumMap;
import java.util.Locale;
import java.util.Map;
import java.util.Properties;
import net.neoforged.fml.loading.FMLPaths;

/** Réglages de l'interface des royaumes : config/buildev-kingdoms.properties (créé au premier démarrage). */
public record KingdomsSettings(boolean enabled, String provider, Map<Action, String> commands) {
    private static final String DEFAULT_FILE = """
            # Interface des royaumes et des villes (mod Buildev Studios)

            # Active l'interface (/royaumes, /villes, touche K).
            enabled=true

            # Source des données : auto (Towny s'il est installé), towny, demo (royaumes fictifs pour tester), none
            provider=auto

            # Commandes exécutées au nom du joueur pour chaque bouton de l'interface ({name} = ville ou royaume visé).
            # Ce sont les commandes de Towny : adapte-les si ton serveur utilise d'autres alias.
            command.town_join=town join {name}
            command.town_leave=town leave
            command.town_spawn=town spawn {name}
            command.town_new=town new {name}
            command.nation_join=nation join {name}
            command.nation_leave=nation leave
            command.nation_spawn=nation spawn {name}
            command.nation_new=nation new {name}
            command.invite_accept=invite accept {name}
            command.invite_deny=invite deny {name}
            """;

    public static KingdomsSettings load() {
        Path file = FMLPaths.CONFIGDIR.get().resolve("buildev-kingdoms.properties");
        Properties props = new Properties();
        try {
            if (!Files.exists(file)) Files.writeString(file, DEFAULT_FILE, StandardCharsets.UTF_8);
            try (Reader reader = Files.newBufferedReader(file, StandardCharsets.UTF_8)) {
                props.load(reader);
            }
        } catch (IOException e) {
            BuildevMod.LOGGER.warn("Impossible de lire {}, réglages par défaut utilisés", file, e);
        }
        Properties defaults = new Properties();
        try {
            defaults.load(new java.io.StringReader(DEFAULT_FILE));
        } catch (IOException ignored) {
            // Texte en mémoire : ne peut pas échouer.
        }
        Map<Action, String> commands = new EnumMap<>(Action.class);
        for (Action a : Action.values()) {
            String key = "command." + a.name().toLowerCase(Locale.ROOT);
            commands.put(a, props.getProperty(key, defaults.getProperty(key, "")).trim());
        }
        return new KingdomsSettings(
                Boolean.parseBoolean(props.getProperty("enabled", "true").trim()),
                props.getProperty("provider", "auto").trim().toLowerCase(Locale.ROOT),
                commands);
    }
}
