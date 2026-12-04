package fr.buildevstudios.mod.kingdoms;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import java.util.ArrayList;
import java.util.List;
import org.jspecify.annotations.Nullable;

/**
 * Données des royaumes et des villes envoyées du serveur au joueur (en JSON).
 * Le serveur les remplit depuis Towny (ou depuis le mode démo) ; l'interface ne fait que les afficher.
 */
public final class KingdomsData {
    private KingdomsData() {}

    public static final Gson GSON = new GsonBuilder().disableHtmlEscaping().create();

    /** Instantané complet envoyé à l'ouverture de l'interface et après chaque action. */
    public static final class Snapshot {
        /** Faux si aucun système de royaumes n'est disponible sur le serveur. */
        public boolean available;
        /** Nom du système utilisé (« Towny », « Démo »…). */
        public String provider = "";
        /** Message à afficher quand le système est indisponible. */
        public @Nullable String message;
        public Me me = new Me();
        public List<NationInfo> nations = new ArrayList<>();
        public List<TownInfo> towns = new ArrayList<>();
        /** Nom de la monnaie (ex. « pièces »), si l'économie est active. */
        public @Nullable String currency;
    }

    /** Situation du joueur qui ouvre l'interface. */
    public static final class Me {
        public String name = "";
        public @Nullable String town;
        public @Nullable String nation;
        public boolean mayor;
        public boolean king;
        /** Grades dans la ville et le royaume (ex. « Assistant », « Shérif »). */
        public List<String> ranks = new ArrayList<>();
        /** Invitations reçues (noms des villes qui invitent). */
        public List<String> invites = new ArrayList<>();
        public @Nullable Double balance;
        public long joinedTownAt;
    }

    public static final class NationInfo {
        public String name = "";
        public @Nullable String tag;
        public @Nullable String king;
        public @Nullable String capital;
        public List<String> towns = new ArrayList<>();
        public int residents;
        public List<String> allies = new ArrayList<>();
        public List<String> enemies = new ArrayList<>();
        public boolean open;
        public boolean isPublic;
        public @Nullable String board;
        public long founded;
        public @Nullable Double bank;
        /** Couleur de la carte (#rrggbb), si le royaume en a une. */
        public @Nullable String color;
    }

    public static final class TownInfo {
        public String name = "";
        public @Nullable String tag;
        public @Nullable String mayor;
        public @Nullable String nation;
        public boolean capital;
        public int residents;
        public List<String> residentNames = new ArrayList<>();
        public int plots;
        public boolean open;
        public boolean isPublic;
        public @Nullable String board;
        public long founded;
        public @Nullable Double bank;
        public @Nullable Spawn spawn;
    }

    public record Spawn(String world, int x, int y, int z) {}

    /** Actions possibles depuis l'interface. */
    public enum Action {
        TOWN_JOIN,
        TOWN_LEAVE,
        TOWN_SPAWN,
        TOWN_NEW,
        NATION_JOIN,
        NATION_LEAVE,
        NATION_SPAWN,
        NATION_NEW,
        INVITE_ACCEPT,
        INVITE_DENY
    }

    /** Les noms de villes et de royaumes : lettres, chiffres, _ et - uniquement (protège les commandes). */
    public static boolean isValidName(@Nullable String name) {
        return name != null && name.matches("[\\p{L}0-9_\\-]{1,40}");
    }
}
