package fr.buildevstudios.mod.client;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Optional;

/**
 * Réglages transmis par le launcher Buildev Studios au lancement du jeu (propriétés Java -D…).
 * Sans « buildev.server », le jeu n'est pas verrouillé (utile en développement).
 */
public final class ClientSettings {
    private ClientSettings() {}

    /** Adresse du serveur (hôte ou hôte:port). */
    public static Optional<String> server() {
        return prop("buildev.server");
    }

    public static String serverName() {
        return prop("buildev.serverName").orElse("le serveur");
    }

    /** Titre de la fenêtre du jeu. */
    public static Optional<String> windowTitle() {
        return prop("buildev.title");
    }

    /** Icône de la fenêtre du jeu (fichier PNG). */
    public static Optional<Path> windowIcon() {
        return prop("buildev.icon").map(Path::of).filter(Files::isRegularFile);
    }

    public static boolean locked() {
        return server().isPresent();
    }

    private static Optional<String> prop(String key) {
        String value = System.getProperty(key);
        return value == null || value.isBlank() ? Optional.empty() : Optional.of(value.trim());
    }
}
