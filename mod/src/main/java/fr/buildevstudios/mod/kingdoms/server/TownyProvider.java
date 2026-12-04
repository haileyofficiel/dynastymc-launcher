package fr.buildevstudios.mod.kingdoms.server;

import fr.buildevstudios.mod.kingdoms.KingdomsData;
import fr.buildevstudios.mod.kingdoms.KingdomsData.Action;
import fr.buildevstudios.mod.kingdoms.KingdomsData.NationInfo;
import fr.buildevstudios.mod.kingdoms.KingdomsData.Snapshot;
import fr.buildevstudios.mod.kingdoms.KingdomsData.TownInfo;
import java.util.Collection;
import java.util.Map;
import net.minecraft.server.level.ServerPlayer;
import org.jspecify.annotations.Nullable;

/**
 * Royaumes et villes de Towny, lus par réflexion (aucune dépendance à la compilation).
 * Les actions passent par les commandes Towny exécutées au nom du joueur.
 */
final class TownyProvider implements KingdomsProvider {
    private static final int MAX_NAMES = 200;
    private final Map<Action, String> commands;

    private TownyProvider(Map<Action, String> commands) {
        this.commands = commands;
    }

    /** Fournisseur Towny si Bukkit et le plugin Towny sont présents, sinon null. */
    static @Nullable TownyProvider create(KingdomsSettings settings) {
        if (!Bukkit.present()) return null;
        Object towny = Bukkit.plugin("Towny");
        if (towny == null) return null;
        return new TownyProvider(settings.commands());
    }

    @Override
    public String name() {
        return "Towny";
    }

    private static @Nullable Object universe() {
        Object towny = Bukkit.plugin("Towny");
        if (towny == null) return null;
        Class<?> cls = Reflect.findClass("com.palmergames.bukkit.towny.TownyUniverse", towny.getClass().getClassLoader());
        return Reflect.call(cls, "getInstance");
    }

    private static @Nullable Double balance(Object owner) {
        // L'économie est optionnelle dans Towny : sans elle, pas de solde.
        return Reflect.decimal(Reflect.call(owner, "getAccount"), "getHoldingBalance|getCachedBalance");
    }

    private static @Nullable String nameOf(@Nullable Object o) {
        return o == null ? null : Reflect.string(o, "getName");
    }

    @Override
    public Snapshot snapshot(ServerPlayer player) {
        Snapshot s = new Snapshot();
        s.provider = name();
        Object universe = universe();
        if (universe == null) {
            s.message = "Towny n'est pas disponible pour le moment.";
            return s;
        }
        s.available = true;

        for (Object nation : Reflect.list(universe, "getNations")) {
            NationInfo n = new NationInfo();
            n.name = nameOf(nation);
            if (n.name == null) continue;
            n.tag = blankToNull(Reflect.string(nation, "getTag"));
            n.king = nameOf(Reflect.call(nation, "getKing"));
            n.capital = nameOf(Reflect.call(nation, "getCapital"));
            n.towns = Reflect.names(Reflect.list(nation, "getTowns"), MAX_NAMES);
            n.residents = Reflect.list(nation, "getResidents").size();
            n.allies = Reflect.names(Reflect.list(nation, "getAllies"), MAX_NAMES);
            n.enemies = Reflect.names(Reflect.list(nation, "getEnemies"), MAX_NAMES);
            n.open = Reflect.bool(nation, "isOpen");
            n.isPublic = Reflect.bool(nation, "isPublic");
            n.board = blankToNull(Reflect.string(nation, "getBoard"));
            n.founded = Reflect.number(nation, "getRegistered");
            n.bank = balance(nation);
            String color = Reflect.string(nation, "getMapColorHexCode");
            if (color != null && color.matches("#?[0-9a-fA-F]{6}")) n.color = color.startsWith("#") ? color : "#" + color;
            s.nations.add(n);
        }

        for (Object town : Reflect.list(universe, "getTowns")) {
            TownInfo t = new TownInfo();
            t.name = nameOf(town);
            if (t.name == null) continue;
            t.tag = blankToNull(Reflect.string(town, "getTag"));
            t.mayor = nameOf(Reflect.call(town, "getMayor"));
            t.nation = nameOf(Reflect.call(town, "getNationOrNull|getNation"));
            t.capital = Reflect.bool(town, "isCapital");
            Collection<?> residents = Reflect.list(town, "getResidents");
            t.residents = residents.size();
            t.residentNames = Reflect.names(residents, MAX_NAMES);
            long plots = Reflect.number(town, "getNumTownBlocks");
            t.plots = (int) (plots > 0 ? plots : Reflect.list(town, "getTownBlocks").size());
            t.open = Reflect.bool(town, "isOpen");
            t.isPublic = Reflect.bool(town, "isPublic");
            t.board = blankToNull(Reflect.string(town, "getBoard"));
            t.founded = Reflect.number(town, "getRegistered");
            t.bank = balance(town);
            Object spawn = Reflect.bool(town, "hasSpawn") ? Reflect.call(town, "getSpawnOrNull|getSpawn") : null;
            if (spawn != null) {
                String world = nameOf(Reflect.call(spawn, "getWorld"));
                t.spawn = new KingdomsData.Spawn(world == null ? "?" : world,
                        (int) Reflect.number(spawn, "getBlockX"), (int) Reflect.number(spawn, "getBlockY"), (int) Reflect.number(spawn, "getBlockZ"));
            }
            s.towns.add(t);
        }

        Object resident = Reflect.call(universe, "getResident", player.getUUID());
        s.me.name = player.getGameProfile().name();
        if (resident != null) {
            s.me.town = nameOf(Reflect.call(resident, "getTownOrNull|getTown"));
            s.me.nation = nameOf(Reflect.call(resident, "getNationOrNull|getNation"));
            s.me.mayor = Reflect.bool(resident, "isMayor");
            s.me.king = Reflect.bool(resident, "isKing");
            for (Object r : Reflect.list(resident, "getTownRanks")) s.me.ranks.add(r.toString());
            for (Object r : Reflect.list(resident, "getNationRanks")) s.me.ranks.add(r.toString());
            s.me.joinedTownAt = Reflect.number(resident, "getJoinedTownAt");
            s.me.balance = balance(resident);
            for (Object invite : Reflect.list(resident, "getReceivedInvites")) {
                String from = nameOf(Reflect.call(invite, "getSender"));
                if (from != null) s.me.invites.add(from);
            }
        }

        Class<?> eco = Reflect.findClass("com.palmergames.bukkit.towny.TownyEconomyHandler", universe.getClass().getClassLoader());
        if (Reflect.bool(eco, "isActive")) s.currency = blankToNull(Reflect.string(eco, "getCurrencyName|getCurrencyNamePlural"));
        return s;
    }

    @Override
    public Result perform(ServerPlayer player, Action action, String target) {
        String template = commands.getOrDefault(action, "");
        if (template.isEmpty()) return new Result(false, "Cette action est désactivée sur le serveur.");
        String command = template.replace("{name}", target);
        boolean ok = Bukkit.runAsPlayer(player, command);
        return ok ? new Result(true, "") : new Result(false, "Towny a refusé la demande.");
    }

    private static @Nullable String blankToNull(@Nullable String s) {
        return s == null || s.isBlank() ? null : s;
    }
}
