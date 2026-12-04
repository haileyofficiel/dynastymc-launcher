package fr.buildevstudios.mod.kingdoms.server;

import fr.buildevstudios.mod.BuildevMod;
import fr.buildevstudios.mod.kingdoms.KingdomsData;
import fr.buildevstudios.mod.kingdoms.KingdomsData.Action;
import fr.buildevstudios.mod.kingdoms.KingdomsData.NationInfo;
import fr.buildevstudios.mod.kingdoms.KingdomsData.Snapshot;
import fr.buildevstudios.mod.kingdoms.KingdomsData.TownInfo;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.level.levelgen.Heightmap;
import net.neoforged.fml.loading.FMLPaths;
import org.jspecify.annotations.Nullable;

/**
 * Royaumes fictifs pour tester ou présenter l'interface sans Towny (provider=demo).
 * Les données sont gardées dans config/buildev-kingdoms-demo.json et les actions fonctionnent vraiment.
 */
final class DemoProvider implements KingdomsProvider {
    private static final Path FILE = FMLPaths.CONFIGDIR.get().resolve("buildev-kingdoms-demo.json");
    private static final long DAY = 24L * 3600 * 1000;

    /** État sauvegardé. */
    static final class State {
        List<NationInfo> nations = new ArrayList<>();
        List<TownInfo> towns = new ArrayList<>();
        /** Invitations en attente : joueur → villes. « * » = tous les nouveaux joueurs. */
        Map<String, List<String>> invites = new HashMap<>();
    }

    private State state;

    DemoProvider() {
        state = load();
    }

    @Override
    public String name() {
        return "Démo";
    }

    private static State load() {
        try {
            if (Files.exists(FILE)) {
                State s = KingdomsData.GSON.fromJson(Files.readString(FILE, StandardCharsets.UTF_8), State.class);
                if (s != null && s.towns != null) return s;
            }
        } catch (IOException | RuntimeException e) {
            BuildevMod.LOGGER.warn("Données de démo illisibles, nouvelles données créées", e);
        }
        State s = seed();
        save(s);
        return s;
    }

    private static void save(State s) {
        try {
            Files.writeString(FILE, KingdomsData.GSON.toJson(s), StandardCharsets.UTF_8);
        } catch (IOException e) {
            BuildevMod.LOGGER.warn("Impossible d'enregistrer {}", FILE, e);
        }
    }

    private static NationInfo nation(String name, String tag, String king, String capital, boolean open, String board, String color, double bank, int daysAgo) {
        NationInfo n = new NationInfo();
        n.name = name;
        n.tag = tag;
        n.king = king;
        n.capital = capital;
        n.open = open;
        n.isPublic = true;
        n.board = board;
        n.color = color;
        n.bank = bank;
        n.founded = System.currentTimeMillis() - daysAgo * DAY;
        return n;
    }

    private static TownInfo town(String name, String mayor, @Nullable String nation, boolean open, String board, int plots, double bank, int daysAgo, int x, int z, String... residents) {
        TownInfo t = new TownInfo();
        t.name = name;
        t.mayor = mayor;
        t.nation = nation;
        t.open = open;
        t.isPublic = true;
        t.board = board;
        t.plots = plots;
        t.bank = bank;
        t.founded = System.currentTimeMillis() - daysAgo * DAY;
        t.spawn = new KingdomsData.Spawn("world", x, 0, z);
        t.residentNames = new ArrayList<>(List.of(residents));
        if (!t.residentNames.contains(mayor)) t.residentNames.add(0, mayor);
        return t;
    }

    private static State seed() {
        State s = new State();
        s.nations.add(nation("Valoria", "VAL", "Aldric", "Hautemont", true,
                "Le plus ancien royaume du continent. Ses chevaliers protègent les routes marchandes du nord.", "#c9a227", 48250, 62));
        s.nations.add(nation("Norvhal", "NRV", "Sigrun", "Fjellborg", false,
                "Peuple des montagnes et des fjords, réputé pour ses forgerons et ses drakkars.", "#4a7fb5", 31700, 41));
        s.nations.add(nation("Empire d'Azur", "AZR", "Cassian", "Port-Azur", true,
                "Puissance maritime du sud. Le commerce des épices fait sa fortune.", "#b5434a", 75120, 23));
        s.nations.get(0).allies.add("Empire d'Azur");
        s.nations.get(2).allies.add("Valoria");
        s.nations.get(1).enemies.add("Empire d'Azur");
        s.nations.get(2).enemies.add("Norvhal");

        s.towns.add(town("Hautemont", "Aldric", "Valoria", true, "Capitale de Valoria. Marché le samedi soir, tournoi chaque mois.", 64, 12400, 62, 120, -80,
                "Elowen", "Bertrand", "Maelis", "Gauvain", "Isolde", "Perceval"));
        s.towns.add(town("Vaudreuil", "Elowen", "Valoria", true, "Village agricole au bord du fleuve. Blé, vin et miel.", 22, 3100, 50, 260, -40, "Thibaut", "Clara"));
        s.towns.add(town("Ostral", "Merwin", "Valoria", false, "Cité minière fortifiée. Sur invitation uniquement.", 31, 5400, 33, 40, -260, "Garance", "Hugo", "Léon"));
        s.towns.add(town("Fjellborg", "Sigrun", "Norvhal", false, "Capitale taillée dans la roche de la montagne.", 48, 9800, 41, -300, -320,
                "Bjorn", "Astrid", "Ivar", "Freya"));
        s.towns.add(town("Kaldvik", "Ivar", "Norvhal", true, "Port de pêche et chantier naval.", 18, 2200, 20, -420, -180, "Solveig"));
        s.towns.add(town("Port-Azur", "Cassian", "Empire d'Azur", true, "Grand port marchand. Les navires partent chaque jour vers les îles.", 72, 21000, 23, 380, 300,
                "Livia", "Marcus", "Octavia", "Silas", "Nerea", "Tiberius", "Junia"));
        s.towns.add(town("Solenne", "Livia", "Empire d'Azur", true, "Ville d'artisans verriers.", 15, 1800, 10, 520, 420, "Aurelio"));
        s.towns.add(town("Bois-Clair", "Odette", null, true, "Hameau indépendant au cœur de la forêt. Tout le monde est bienvenu !", 9, 650, 5, -150, 220, "Rémi"));
        s.invites.put("*", new ArrayList<>(List.of("Ostral")));
        return s;
    }

    private @Nullable TownInfo townOf(String player) {
        for (TownInfo t : state.towns) if (t.residentNames.contains(player)) return t;
        return null;
    }

    private @Nullable TownInfo findTown(String name) {
        for (TownInfo t : state.towns) if (t.name.equalsIgnoreCase(name)) return t;
        return null;
    }

    private @Nullable NationInfo findNation(String name) {
        for (NationInfo n : state.nations) if (n.name.equalsIgnoreCase(name)) return n;
        return null;
    }

    private List<String> invitesOf(String player) {
        List<String> own = state.invites.get(player);
        if (own != null) return own;
        // Les nouveaux joueurs reçoivent l'invitation de démonstration.
        List<String> copy = new ArrayList<>(state.invites.getOrDefault("*", List.of()));
        state.invites.put(player, copy);
        return copy;
    }

    @Override
    public Snapshot snapshot(ServerPlayer player) {
        String me = player.getGameProfile().name();
        Snapshot s = new Snapshot();
        s.available = true;
        s.provider = name();
        s.currency = "pièces d'or";
        for (NationInfo n : state.nations) {
            n.towns = new ArrayList<>();
            n.residents = 0;
            for (TownInfo t : state.towns) {
                if (n.name.equals(t.nation)) {
                    n.towns.add(t.name);
                    n.residents += t.residentNames.size();
                }
            }
            s.nations.add(n);
        }
        for (TownInfo t : state.towns) {
            t.residents = t.residentNames.size();
            NationInfo n = t.nation == null ? null : findNation(t.nation);
            t.capital = n != null && t.name.equals(n.capital);
            s.towns.add(t);
        }
        s.me.name = me;
        TownInfo mine = townOf(me);
        if (mine != null) {
            s.me.town = mine.name;
            s.me.nation = mine.nation;
            s.me.mayor = me.equals(mine.mayor);
            NationInfo n = mine.nation == null ? null : findNation(mine.nation);
            s.me.king = n != null && me.equals(n.king);
            if (s.me.mayor) s.me.ranks.add("Maire");
            if (s.me.king) s.me.ranks.add("Roi");
        } else {
            s.me.invites.addAll(invitesOf(me));
        }
        s.me.balance = 250.0;
        return s;
    }

    @Override
    public Result perform(ServerPlayer player, Action action, String target) {
        String me = player.getGameProfile().name();
        TownInfo mine = townOf(me);
        Result result = switch (action) {
            case TOWN_JOIN, INVITE_ACCEPT -> {
                TownInfo t = findTown(target);
                if (t == null) yield new Result(false, "Cette ville n'existe pas.");
                if (mine != null) yield new Result(false, "Tu fais déjà partie de " + mine.name + ".");
                boolean invited = invitesOf(me).contains(t.name);
                if (!t.open && !invited) yield new Result(false, t.name + " est fermée : il faut une invitation du maire.");
                t.residentNames.add(me);
                invitesOf(me).remove(t.name);
                yield new Result(true, "Bienvenue à " + t.name + " !");
            }
            case INVITE_DENY -> {
                invitesOf(me).remove(target);
                yield new Result(true, "Invitation de " + target + " refusée.");
            }
            case TOWN_LEAVE -> {
                if (mine == null) yield new Result(false, "Tu n'es dans aucune ville.");
                if (me.equals(mine.mayor)) yield new Result(false, "Un maire ne peut pas quitter sa ville : transmets d'abord la mairie.");
                mine.residentNames.remove(me);
                yield new Result(true, "Tu as quitté " + mine.name + ".");
            }
            case TOWN_NEW -> {
                if (mine != null) yield new Result(false, "Quitte d'abord " + mine.name + " pour fonder une ville.");
                if (findTown(target) != null) yield new Result(false, "Une ville porte déjà ce nom.");
                TownInfo t = town(target, me, null, false, "Ville fondée par " + me + ".", 1, 0, 0, player.getBlockX(), player.getBlockZ());
                state.towns.add(t);
                yield new Result(true, "Ville " + target + " fondée ! Tu en es le maire.");
            }
            case NATION_NEW -> {
                if (mine == null || !me.equals(mine.mayor)) yield new Result(false, "Seul un maire peut fonder un royaume.");
                if (mine.nation != null) yield new Result(false, mine.name + " fait déjà partie de " + mine.nation + ".");
                if (findNation(target) != null) yield new Result(false, "Un royaume porte déjà ce nom.");
                state.nations.add(nation(target, null, me, mine.name, false, "Royaume fondé par " + me + ".", "#ffffff", 0, 0));
                mine.nation = target;
                yield new Result(true, "Royaume " + target + " fondé ! Longue vie au roi.");
            }
            case NATION_JOIN -> {
                NationInfo n = findNation(target);
                if (n == null) yield new Result(false, "Ce royaume n'existe pas.");
                if (mine == null || !me.equals(mine.mayor)) yield new Result(false, "Seul le maire peut faire entrer sa ville dans un royaume.");
                if (mine.nation != null) yield new Result(false, mine.name + " fait déjà partie de " + mine.nation + ".");
                if (!n.open) yield new Result(false, n.name + " n'accepte pas de nouvelles villes pour le moment.");
                mine.nation = n.name;
                yield new Result(true, mine.name + " rejoint " + n.name + " !");
            }
            case NATION_LEAVE -> {
                if (mine == null || !me.equals(mine.mayor) || mine.nation == null) yield new Result(false, "Seul le maire d'une ville membre peut quitter le royaume.");
                NationInfo n = findNation(mine.nation);
                if (n != null && mine.name.equals(n.capital)) yield new Result(false, "La capitale ne peut pas quitter son royaume.");
                String old = mine.nation;
                mine.nation = null;
                yield new Result(true, mine.name + " a quitté " + old + ".");
            }
            case TOWN_SPAWN -> {
                TownInfo t = findTown(target);
                yield t == null ? new Result(false, "Cette ville n'existe pas.") : teleport(player, t);
            }
            case NATION_SPAWN -> {
                NationInfo n = findNation(target);
                TownInfo capital = n == null || n.capital == null ? null : findTown(n.capital);
                yield capital == null ? new Result(false, "Ce royaume n'a pas de capitale.") : teleport(player, capital);
            }
        };
        if (result.ok()) save(state);
        return result;
    }

    private static Result teleport(ServerPlayer player, TownInfo town) {
        if (town.spawn == null) return new Result(false, town.name + " n'a pas de point de téléportation.");
        ServerLevel level = player.level().getServer().overworld();
        int x = town.spawn.x();
        int z = town.spawn.z();
        int y = level.getHeight(Heightmap.Types.MOTION_BLOCKING, x, z);
        player.teleportTo(level, x + 0.5, y, z + 0.5, Set.of(), player.getYRot(), player.getXRot(), true);
        return new Result(true, "Bienvenue à " + town.name + " !");
    }
}
