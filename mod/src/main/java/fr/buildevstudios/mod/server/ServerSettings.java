package fr.buildevstudios.mod.server;

import fr.buildevstudios.mod.BuildevMod;
import java.io.IOException;
import java.io.Reader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Properties;
import net.neoforged.fml.loading.FMLPaths;

/** Réglages côté serveur, dans config/buildev-server.properties (créé au premier démarrage). */
public record ServerSettings(boolean requireMod, boolean statsEnabled, String statsBind, int statsPort) {
    private static final String DEFAULT_FILE = """
            # Réglages du mod Buildev Studios (côté serveur)

            # Refuser les joueurs qui n'ont pas le mod Buildev, c'est-à-dire qui ne passent pas par le launcher.
            require-mod=true

            # Statistiques des joueurs, lues par le launcher (temps de jeu, morts, éliminations…).
            # Adresse publique : http://<ip-du-serveur>:<port>/stats/<uuid>  (pense à ouvrir le port)
            stats.enabled=true
            stats.bind=0.0.0.0
            stats.port=25580
            """;

    public static ServerSettings load() {
        Path file = FMLPaths.CONFIGDIR.get().resolve("buildev-server.properties");
        Properties props = new Properties();
        try {
            if (!Files.exists(file)) Files.writeString(file, DEFAULT_FILE, StandardCharsets.UTF_8);
            try (Reader reader = Files.newBufferedReader(file, StandardCharsets.UTF_8)) {
                props.load(reader);
            }
        } catch (IOException e) {
            BuildevMod.LOGGER.warn("Impossible de lire {}, réglages par défaut utilisés", file, e);
        }
        int port;
        try {
            port = Integer.parseInt(props.getProperty("stats.port", "25580").trim());
        } catch (NumberFormatException e) {
            port = 25580;
        }
        return new ServerSettings(
                Boolean.parseBoolean(props.getProperty("require-mod", "true").trim()),
                Boolean.parseBoolean(props.getProperty("stats.enabled", "true").trim()),
                props.getProperty("stats.bind", "0.0.0.0").trim(),
                port);
    }
}
