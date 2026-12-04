package fr.buildevstudios.mod.client;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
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

    /** Lien ajouté au menu Échap. */
    public record MenuLink(String label, URI uri) {}

    /** Liens du menu Échap, transmis en JSON encodé en base64 (buildev.links). */
    public static List<MenuLink> menuLinks() {
        List<MenuLink> links = new ArrayList<>();
        Optional<String> raw = prop("buildev.links");
        if (raw.isEmpty()) return links;
        try {
            String json = new String(Base64.getUrlDecoder().decode(raw.get()), StandardCharsets.UTF_8);
            for (JsonElement e : JsonParser.parseString(json).getAsJsonArray()) {
                JsonObject o = e.getAsJsonObject();
                URI uri = URI.create(o.get("url").getAsString());
                if (!"https".equals(uri.getScheme())) continue;
                links.add(new MenuLink(o.get("label").getAsString(), uri));
                if (links.size() == 4) break;
            }
        } catch (RuntimeException ignored) {
            // Liens mal formés : on n'affiche rien plutôt que de bloquer le jeu.
        }
        return links;
    }

    public static boolean locked() {
        return server().isPresent();
    }

    private static Optional<String> prop(String key) {
        String value = System.getProperty(key);
        return value == null || value.isBlank() ? Optional.empty() : Optional.of(value.trim());
    }
}
