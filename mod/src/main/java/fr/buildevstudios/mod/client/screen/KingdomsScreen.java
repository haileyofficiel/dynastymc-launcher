package fr.buildevstudios.mod.client.screen;

import static fr.buildevstudios.mod.client.ui.Ui.Type.BODY;
import static fr.buildevstudios.mod.client.ui.Ui.Type.BODY_BOLD;
import static fr.buildevstudios.mod.client.ui.Ui.Type.DISPLAY;
import static fr.buildevstudios.mod.client.ui.Ui.Type.HEADING;
import static fr.buildevstudios.mod.client.ui.Ui.Type.LABEL;

import fr.buildevstudios.mod.BuildevMod;
import fr.buildevstudios.mod.client.KingdomsClient;
import fr.buildevstudios.mod.client.ui.Anim;
import fr.buildevstudios.mod.client.ui.Ui;
import fr.buildevstudios.mod.kingdoms.KingdomsData;
import fr.buildevstudios.mod.kingdoms.KingdomsData.Action;
import fr.buildevstudios.mod.kingdoms.KingdomsData.NationInfo;
import fr.buildevstudios.mod.kingdoms.KingdomsData.Snapshot;
import fr.buildevstudios.mod.kingdoms.KingdomsData.TownInfo;
import java.text.NumberFormat;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.function.Predicate;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.components.EditBox;
import net.minecraft.client.input.CharacterEvent;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;
import net.minecraft.util.Util;
import org.jspecify.annotations.Nullable;

/**
 * Interface plein écran des royaumes et des villes (Towny), style « site web » noir et blanc.
 * Rendu en mode immédiat : chaque image redessine tout et enregistre les zones cliquables.
 */
public final class KingdomsScreen extends net.minecraft.client.gui.screens.Screen {
    public enum Tab {
        HOME("Accueil"),
        NATIONS("Royaumes"),
        TOWNS("Villes");

        final String label;

        Tab(String label) {
            this.label = label;
        }
    }

    private enum Sort {
        POPULATION("Population"),
        SIZE("Taille"),
        NAME("Nom");

        final String label;

        Sort(String label) {
            this.label = label;
        }
    }

    private record Detail(boolean nation, String name) {}

    private record Hit(int x, int y, int w, int h, Runnable action, boolean clipped) {}

    private static final Identifier LOGO = Identifier.fromNamespaceAndPath(BuildevMod.MOD_ID, "textures/gui/logo.png");
    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("d MMMM yyyy", Locale.FRENCH);
    private static final int MAX_CONTENT = 640;
    private static final int GAP = 8;

    private Tab tab;
    private @Nullable Detail detail;
    private final Map<Tab, Sort> sort = new HashMap<>(Map.of(Tab.NATIONS, Sort.POPULATION, Tab.TOWNS, Sort.POPULATION));

    // Animations
    private final long openedAt = Util.getMillis();
    private long pageAt = openedAt;
    private boolean detailTransition;
    private long lastFrame = -1;
    private float scroll;
    private float scrollTarget;
    private float maxScroll;
    private float underlineX = -1;
    private float underlineW;
    private final Map<String, Float> hover = new HashMap<>();

    // Zones cliquables de l'image en cours (et zone visible de la liste qui défile).
    private final List<Hit> hits = new ArrayList<>();
    private int clipTop;
    private int clipBottom;
    private double mouseX;
    private double mouseY;

    private @Nullable EditBox search;
    private @Nullable Dialog dialog;

    /** Fenêtre de confirmation ou de saisie. */
    private final class Dialog {
        final String title;
        final String message;
        final String confirm;
        final Action action;
        final String target;
        final boolean danger;
        final @Nullable EditBox input;
        final long at = Util.getMillis();
        final List<Hit> dialogHits = new ArrayList<>();

        Dialog(String title, String message, String confirm, Action action, String target, boolean danger, boolean withInput) {
            this.title = title;
            this.message = message;
            this.confirm = confirm;
            this.action = action;
            this.target = target;
            this.danger = danger;
            if (withInput) {
                input = new EditBox(font, 0, 0, 200, 16, Component.literal("Nom"));
                input.setBordered(false);
                input.setMaxLength(40);
                input.setTextColor(Ui.TEXT);
                Ui.styleInput(input, "Nom…");
                input.setFilter(s -> s.isEmpty() || KingdomsData.isValidName(s));
                addWidget(input);
                setFocused(input);
                input.setFocused(true);
            } else {
                input = null;
            }
        }

        void close() {
            if (input != null) removeWidget(input);
            dialog = null;
            if (search != null) setFocused(search);
        }

        void submit() {
            String value = input != null ? input.getValue().trim() : target;
            if (input != null && !KingdomsData.isValidName(value)) {
                KingdomsClient.toast("Nom invalide : lettres, chiffres, _ et - uniquement.", false);
                return;
            }
            close();
            run(action, value);
        }
    }

    public KingdomsScreen(Tab tab) {
        super(Component.literal("Royaumes"));
        this.tab = tab;
    }

    @Override
    protected void init() {
        search = new EditBox(font, 0, 0, 160, 14, Component.literal("Rechercher"));
        search.setBordered(false);
        search.setMaxLength(40);
        search.setTextColor(Ui.TEXT);
        Ui.styleInput(search, "Rechercher…");
        search.setResponder(s -> {
            scrollTarget = 0;
            pageAt = Util.getMillis() - 120;
        });
        addWidget(search);
    }

    @Override
    public boolean isPauseScreen() {
        return false;
    }

    @Override
    public void renderBackground(GuiGraphics g, int mouseX, int mouseY, float partialTick) {
        // Fond dessiné dans render() : pas de flou ni de panorama.
    }

    // ------------------------------------------------------------------ Navigation

    private void setTab(Tab t) {
        if (tab == t && detail == null) return;
        tab = t;
        detail = null;
        if (search != null) search.setValue("");
        detailTransition = false;
        resetPage();
    }

    private void openDetail(boolean nation, String name) {
        detail = new Detail(nation, name);
        detailTransition = true;
        resetPage();
    }

    private void back() {
        detail = null;
        detailTransition = true;
        resetPage();
    }

    private void resetPage() {
        pageAt = Util.getMillis();
        scroll = 0;
        scrollTarget = 0;
    }

    private void run(Action action, String target) {
        KingdomsClient.sendAction(action, target);
        // Après une téléportation, on ferme l'interface pour voir l'arrivée.
        if (action == Action.TOWN_SPAWN || action == Action.NATION_SPAWN) onClose();
    }

    private void confirm(String title, String message, String label, Action action, String target, boolean danger) {
        dialog = new Dialog(title, message, label, action, target, danger, false);
    }

    private void ask(String title, String message, String label, Action action) {
        dialog = new Dialog(title, message, label, action, "", false, true);
    }

    // ------------------------------------------------------------------ Rendu

    @Override
    public void render(GuiGraphics g, int mx, int my, float partialTick) {
        long now = Util.getMillis();
        float dt = lastFrame < 0 ? 16f : Math.min(100f, now - lastFrame);
        lastFrame = now;
        mouseX = mx;
        mouseY = my;
        hits.clear();

        float open = Anim.progress(now, openedAt, 380);
        g.fill(0, 0, width, height, Ui.alpha(0xF5050505, open));

        int cw = Math.min(width - 40, MAX_CONTENT);
        int left = (width - cw) / 2;

        renderHeader(g, left, cw, open, dt, now);

        Snapshot s = KingdomsClient.snapshot();
        int top = 52;
        if (s == null) {
            renderLoading(g, now);
        } else if (!s.available) {
            renderMessage(g, s.message == null ? "Indisponible." : s.message, open);
        } else {
            boolean listTab = detail == null && tab != Tab.HOME;
            if (search != null) search.visible = listTab && dialog == null;
            if (listTab) top = renderToolbar(g, left, cw, top, open);

            clipTop = top;
            clipBottom = height - 10;
            scroll = Anim.approach(scroll, scrollTarget, dt, 70);

            float page = Anim.progress(now, pageAt, 320);
            int dx = detailTransition ? Math.round((1 - page) * 18) : 0;
            int dy = detailTransition ? 0 : Math.round((1 - page) * 10);

            g.enableScissor(0, clipTop, width, clipBottom);
            g.pose().pushMatrix();
            g.pose().translate(dx, dy);
            int y0 = clipTop + 6 - Math.round(scroll);
            int contentEnd;
            float alpha = open * page;
            if (detail != null && detail.nation()) contentEnd = renderNationDetail(g, s, left, cw, y0, alpha, now);
            else if (detail != null) contentEnd = renderTownDetail(g, s, left, cw, y0, alpha, now);
            else contentEnd = switch (tab) {
                case HOME -> renderHome(g, s, left, cw, y0, alpha, now);
                case NATIONS -> renderNations(g, s, left, cw, y0, alpha, now);
                case TOWNS -> renderTowns(g, s, left, cw, y0, alpha, now);
            };
            g.pose().popMatrix();
            g.disableScissor();

            float contentH = contentEnd + Math.round(scroll) - (clipTop + 6) + 20;
            maxScroll = Math.max(0, contentH - (clipBottom - clipTop));
            scrollTarget = Math.min(scrollTarget, maxScroll);
            renderScrollbar(g, left + cw + 8, open);
        }

        if (dialog != null) renderDialog(g, now);
        renderToasts(g, now);
    }

    private void renderHeader(GuiGraphics g, int left, int cw, float open, float dt, long now) {
        int y = 14;
        // Logo Buildev Studios
        int logoH = 13;
        int logoW = Math.round(logoH * 1200f / 378f);
        g.blit(RenderPipelines.GUI_TEXTURED, LOGO, left, y, 0f, 0f, logoW, logoH, 1200, 378, 1200, 378, Ui.alpha(Ui.WHITE, open));

        // Onglets
        int x = left + logoW + 26;
        float targetX = 0;
        float targetW = 0;
        for (Tab t : Tab.values()) {
            int w = Ui.width(t.label, BODY_BOLD);
            boolean active = t == tab;
            String key = "tab:" + t;
            boolean hovered = Ui.inside(mouseX, mouseY, x - 6, y - 4, w + 12, 20);
            float h = hoverAmount(key, hovered, dt);
            int color = active ? Ui.TEXT : Ui.mix(Ui.MUTED, Ui.TEXT, h);
            Ui.draw(g, t.label, BODY_BOLD, x, y + 3, Ui.alpha(color, open));
            if (active) {
                targetX = x;
                targetW = w;
            }
            Tab target = t;
            hits.add(new Hit(x - 6, y - 4, w + 12, 20, () -> setTab(target), false));
            x += w + 22;
        }
        if (underlineX < 0) {
            underlineX = targetX;
            underlineW = targetW;
        }
        underlineX = Anim.approach(underlineX, targetX, dt, 60);
        underlineW = Anim.approach(underlineW, targetW, dt, 60);
        g.fill(Math.round(underlineX), y + 16, Math.round(underlineX + underlineW), y + 17, Ui.alpha(Ui.WHITE, open));

        // Fermer
        String close = "Fermer  ✕";
        int cwid = Ui.width(close, BODY_BOLD);
        int cx = left + cw - cwid;
        boolean ch = Ui.inside(mouseX, mouseY, cx - 6, y - 4, cwid + 12, 20);
        Ui.draw(g, close, BODY_BOLD, cx, y + 3, Ui.alpha(Ui.mix(Ui.MUTED, Ui.TEXT, hoverAmount("close", ch, dt)), open));
        hits.add(new Hit(cx - 6, y - 4, cwid + 12, 20, this::onClose, false));

        g.fill(left, 40, left + cw, 41, Ui.alpha(Ui.BORDER, open));
    }

    private void renderLoading(GuiGraphics g, long now) {
        int cx = width / 2;
        int cy = height / 2;
        for (int i = 0; i < 3; i++) {
            float t = ((now + i * 160) % 1000) / 1000f;
            float a = 0.25f + 0.75f * (float) Math.sin(t * Math.PI);
            g.fill(cx - 13 + i * 10, cy - 2, cx - 9 + i * 10, cy + 2, Ui.alpha(Ui.WHITE, a));
        }
        Ui.drawCentered(g, "Chargement des royaumes…", BODY, cx, cy + 14, Ui.MUTED);
    }

    private void renderMessage(GuiGraphics g, String message, float alpha) {
        Ui.drawCentered(g, "Royaumes indisponibles", HEADING, width / 2, height / 2 - 14, Ui.alpha(Ui.TEXT, alpha));
        Ui.drawCentered(g, message, BODY, width / 2, height / 2 + 4, Ui.alpha(Ui.MUTED, alpha));
    }

    private int renderToolbar(GuiGraphics g, int left, int cw, int top, float open) {
        int y = top;
        int boxW = Math.min(220, cw / 2);
        Ui.card(g, left, y, boxW, 22, 6, Ui.SURFACE, Ui.alpha(search != null && search.isFocused() ? Ui.BORDER_STRONG : Ui.BORDER, open));
        Ui.searchIcon(g, left + 9, y + 7, Ui.alpha(Ui.MUTED, open));
        if (search != null) {
            search.setX(left + 22);
            search.setY(y + 7);
            search.setWidth(boxW - 30);
            search.render(g, (int) mouseX, (int) mouseY, 0);
            hits.add(new Hit(left, y, boxW, 22, () -> setFocused(search), false));
        }
        // Tri
        int x = left + cw;
        Sort current = sort.get(tab);
        for (int i = Sort.values().length - 1; i >= 0; i--) {
            Sort so = Sort.values()[i];
            String label = so == Sort.SIZE && tab == Tab.NATIONS ? "Villes" : so == Sort.SIZE ? "Parcelles" : so.label;
            int w = Ui.width(label, LABEL) + 16;
            x -= w;
            boolean active = so == current;
            boolean hov = Ui.inside(mouseX, mouseY, x, y + 3, w, 16);
            Ui.roundRect(g, x, y + 3, w, 16, 8, Ui.alpha(active ? Ui.WHITE : hov ? Ui.SURFACE_3 : Ui.SURFACE_2, open));
            Ui.draw(g, label, LABEL, x + 8, y + 8, Ui.alpha(active ? Ui.BLACK : Ui.MUTED, open));
            hits.add(new Hit(x, y + 3, w, 16, () -> {
                sort.put(tab, so);
                pageAt = Util.getMillis();
            }, false));
            x -= 4;
        }
        Ui.drawRight(g, "Trier par", LABEL, x - 4, y + 8, Ui.alpha(Ui.FAINT, open));
        return y + 30;
    }

    private void renderScrollbar(GuiGraphics g, int x, float open) {
        if (maxScroll <= 0) return;
        int h = clipBottom - clipTop;
        float ratio = h / (h + maxScroll);
        int barH = Math.max(20, Math.round(h * ratio));
        int barY = clipTop + Math.round((h - barH) * (scroll / maxScroll));
        Ui.roundRect(g, x, barY, 3, barH, 1, Ui.alpha(0x40FFFFFF, open));
    }

    // ------------------------------------------------------------------ Accueil

    private int renderHome(GuiGraphics g, Snapshot s, int left, int cw, int y, float a, long now) {
        KingdomsData.Me me = s.me;
        Ui.draw(g, "Bonjour, " + me.name, DISPLAY, left, y, Ui.alpha(Ui.TEXT, a));
        y += DISPLAY.height + 6;
        String status = me.town == null
                ? "Tu n'appartiens à aucune ville pour le moment."
                : "Citoyen " + de(me.town) + (me.nation != null ? " · Royaume " + de(me.nation) : " · Ville indépendante")
                        + (me.ranks.isEmpty() ? "" : " · " + String.join(", ", me.ranks));
        Ui.draw(g, status, BODY, left, y, Ui.alpha(Ui.MUTED, a));
        y += 20;

        // Cartes de situation
        int cardW = (cw - 2 * GAP) / 3;
        statCard(g, left, y, cardW, "VILLE", me.town == null ? "Aucune" : me.town, me.mayor ? "Tu en es le maire" : me.town != null ? "Citoyen" : "Rejoins-en une !",
                me.town == null ? null : () -> openDetail(false, me.town), a, 0, now);
        statCard(g, left + cardW + GAP, y, cardW, "ROYAUME", me.nation == null ? "Aucun" : me.nation, me.king ? "Tu en es le roi" : me.nation != null ? "Sujet du royaume" : "Indépendant",
                me.nation == null ? null : () -> openDetail(true, me.nation), a, 1, now);
        statCard(g, left + 2 * (cardW + GAP), y, cardW, "SOLDE", me.balance == null ? "—" : money(me.balance, s), s.currency == null ? "Économie désactivée" : "Ton compte",
                null, a, 2, now);
        y += 56;

        // Actions rapides
        List<Btn> actions = new ArrayList<>();
        if (me.town == null) {
            actions.add(new Btn("Fonder une ville", true, () -> ask("Fonder une ville", "Choisis le nom de ta ville. Tu en deviendras le maire.", "Fonder", Action.TOWN_NEW)));
            actions.add(new Btn("Parcourir les villes", false, () -> setTab(Tab.TOWNS)));
        } else {
            TownInfo myTown = town(s, me.town);
            if (myTown != null && myTown.spawn != null) actions.add(new Btn("Aller à ma ville", true, () -> run(Action.TOWN_SPAWN, me.town)));
            actions.add(new Btn("Voir ma ville", false, () -> openDetail(false, me.town)));
            if (me.mayor && me.nation == null) {
                actions.add(new Btn("Fonder un royaume", false, () -> ask("Fonder un royaume", "Choisis le nom du royaume. " + me.town + " en sera la capitale.", "Fonder", Action.NATION_NEW)));
                actions.add(new Btn("Rejoindre un royaume", false, () -> setTab(Tab.NATIONS)));
            }
            if (me.nation != null) actions.add(new Btn("Voir mon royaume", false, () -> openDetail(true, me.nation)));
            if (!me.mayor) actions.add(new Btn("Quitter ma ville", false, () -> confirm("Quitter " + me.town + " ?", "Tu perdras ta citoyenneté et l'accès à la ville.", "Quitter", Action.TOWN_LEAVE, "", true)));
        }
        y = buttonRow(g, actions, left, y, a) + 18;

        // Invitations
        if (!me.invites.isEmpty()) {
            y = sectionTitle(g, "INVITATIONS", left, y, a);
            for (int i = 0; i < me.invites.size(); i++) {
                String from = me.invites.get(i);
                float ra = a * rowAlpha(now, i + 3);
                Ui.card(g, left, y, cw, 32, 8, Ui.SURFACE, Ui.alpha(Ui.BORDER_STRONG, ra));
                Ui.draw(g, from, HEADING, left + 12, y + 11, Ui.alpha(Ui.TEXT, ra));
                Ui.draw(g, "t'invite à rejoindre sa ville", BODY, left + 16 + Ui.width(from, HEADING), y + 13, Ui.alpha(Ui.MUTED, ra));
                List<Btn> b = List.of(
                        new Btn("Refuser", false, () -> run(Action.INVITE_DENY, from)),
                        new Btn("Accepter", true, () -> confirm("Rejoindre " + from + " ?", "Tu deviendras citoyen " + de(from) + ".", "Accepter", Action.INVITE_ACCEPT, from, false)));
                buttonRowRight(g, b, left + cw - 8, y + 6, ra);
                y += 38;
            }
            y += 10;
        }

        // Le monde en chiffres
        y = sectionTitle(g, "LE MONDE", left, y, a);
        int residents = 0;
        for (TownInfo t : s.towns) residents += t.residents;
        int w3 = (cw - 2 * GAP) / 3;
        statCard(g, left, y, w3, "ROYAUMES", String.valueOf(s.nations.size()), "", () -> setTab(Tab.NATIONS), a, 3, now);
        statCard(g, left + w3 + GAP, y, w3, "VILLES", String.valueOf(s.towns.size()), "", () -> setTab(Tab.TOWNS), a, 4, now);
        statCard(g, left + 2 * (w3 + GAP), y, w3, "HABITANTS", String.valueOf(residents), "", null, a, 5, now);
        y += 56;

        // Royaumes les plus peuplés
        List<NationInfo> top = new ArrayList<>(s.nations);
        top.sort(Comparator.comparingInt((NationInfo n) -> n.residents).reversed());
        if (!top.isEmpty()) {
            y = sectionTitle(g, "ROYAUMES LES PLUS PEUPLÉS", left, y, a);
            for (int i = 0; i < Math.min(3, top.size()); i++) y = nationRow(g, s, top.get(i), left, cw, y, a * rowAlpha(now, i + 6), i + 1);
        }
        return y;
    }

    // ------------------------------------------------------------------ Listes

    private int renderNations(GuiGraphics g, Snapshot s, int left, int cw, int y, float a, long now) {
        String q = query();
        List<NationInfo> list = new ArrayList<>(s.nations.stream().filter(matches(q, n -> n.name + " " + n.tag + " " + n.king + " " + n.capital)).toList());
        Comparator<NationInfo> cmp = switch (sort.get(Tab.NATIONS)) {
            case POPULATION -> Comparator.comparingInt((NationInfo n) -> n.residents).reversed();
            case SIZE -> Comparator.comparingInt((NationInfo n) -> n.towns.size()).reversed();
            case NAME -> Comparator.comparing((NationInfo n) -> n.name, String.CASE_INSENSITIVE_ORDER);
        };
        list.sort(cmp);
        Ui.draw(g, list.size() + (list.size() > 1 ? " royaumes" : " royaume"), LABEL, left, y, Ui.alpha(Ui.FAINT, a));
        y += 12;
        if (list.isEmpty()) return emptyState(g, q, left, cw, y, a);
        for (int i = 0; i < list.size(); i++) y = nationRow(g, s, list.get(i), left, cw, y, a * rowAlpha(now, i), 0);
        return y;
    }

    private int renderTowns(GuiGraphics g, Snapshot s, int left, int cw, int y, float a, long now) {
        String q = query();
        List<TownInfo> list = new ArrayList<>(s.towns.stream().filter(matches(q, t -> t.name + " " + t.tag + " " + t.mayor + " " + t.nation)).toList());
        Comparator<TownInfo> cmp = switch (sort.get(Tab.TOWNS)) {
            case POPULATION -> Comparator.comparingInt((TownInfo t) -> t.residents).reversed();
            case SIZE -> Comparator.comparingInt((TownInfo t) -> t.plots).reversed();
            case NAME -> Comparator.comparing((TownInfo t) -> t.name, String.CASE_INSENSITIVE_ORDER);
        };
        list.sort(cmp);
        Ui.draw(g, list.size() + (list.size() > 1 ? " villes" : " ville"), LABEL, left, y, Ui.alpha(Ui.FAINT, a));
        y += 12;
        if (list.isEmpty()) return emptyState(g, q, left, cw, y, a);
        for (int i = 0; i < list.size(); i++) y = townRow(g, s, list.get(i), left, cw, y, a * rowAlpha(now, i));
        return y;
    }

    private int emptyState(GuiGraphics g, String q, int left, int cw, int y, float a) {
        Ui.drawCentered(g, q.isEmpty() ? "Rien pour le moment." : "Aucun résultat pour « " + q + " ».", BODY, left + cw / 2, y + 30, Ui.alpha(Ui.MUTED, a));
        return y + 60;
    }

    private int nationRow(GuiGraphics g, Snapshot s, NationInfo n, int left, int cw, int y, float a, int rank) {
        int h = 40;
        String key = "nation:" + n.name;
        boolean hov = visibleHover(left, y, cw, h);
        float ha = hoverAmount(key, hov, 16);
        boolean mine = n.name.equals(s.me.nation);
        int lift = Math.round(ha * 1.5f);
        Ui.card(g, left, y - lift, cw, h, 8, Ui.alpha(Ui.mix(Ui.SURFACE, Ui.SURFACE_2, ha), a), Ui.alpha(Ui.mix(mine ? Ui.BORDER_STRONG : Ui.BORDER, Ui.BORDER_STRONG, ha), a));
        int yy = y - lift;
        badge(g, left + 10, yy + 8, rank > 0 ? String.valueOf(rank) : initials(n.tag != null ? n.tag : n.name), a);
        int tx = left + 44;
        Ui.draw(g, n.name, HEADING, tx, yy + 7, Ui.alpha(Ui.TEXT, a));
        int px = tx + Ui.width(n.name, HEADING) + 6;
        if (n.tag != null) px = pill(g, n.tag, px, yy + 7, false, a) + 4;
        if (mine) px = pill(g, "TON ROYAUME", px, yy + 7, true, a) + 4;
        int rx = left + cw - 14;
        rx = rowStat(g, rx, yy, String.valueOf(n.residents), n.residents > 1 ? "habitants" : "habitant", a);
        rx = rowStat(g, rx - 18, yy, String.valueOf(n.towns.size()), n.towns.size() > 1 ? "villes" : "ville", a);
        String status = n.open ? "OUVERT" : "SUR DEMANDE";
        int pillX = rx - 18 - Ui.width(status, LABEL) - 10;
        pill(g, status, pillX, yy + 15, false, a);
        String sub = "Roi " + orDash(n.king) + "  ·  Capitale " + orDash(n.capital);
        Ui.draw(g, Ui.ellipsize(sub, BODY, pillX - 10 - tx), BODY, tx, yy + 23, Ui.alpha(Ui.MUTED, a));
        addListHit(left, y, cw, h, () -> openDetail(true, n.name));
        return y + h + 6;
    }

    private int townRow(GuiGraphics g, Snapshot s, TownInfo t, int left, int cw, int y, float a) {
        int h = 40;
        String key = "town:" + t.name;
        boolean hov = visibleHover(left, y, cw, h);
        float ha = hoverAmount(key, hov, 16);
        boolean mine = t.name.equals(s.me.town);
        int lift = Math.round(ha * 1.5f);
        int yy = y - lift;
        Ui.card(g, left, yy, cw, h, 8, Ui.alpha(Ui.mix(Ui.SURFACE, Ui.SURFACE_2, ha), a), Ui.alpha(Ui.mix(mine ? Ui.BORDER_STRONG : Ui.BORDER, Ui.BORDER_STRONG, ha), a));
        badge(g, left + 10, yy + 8, initials(t.name), a);
        int tx = left + 44;
        Ui.draw(g, t.name, HEADING, tx, yy + 7, Ui.alpha(Ui.TEXT, a));
        int px = tx + Ui.width(t.name, HEADING) + 6;
        if (t.capital) px = pill(g, "CAPITALE", px, yy + 7, false, a) + 4;
        if (mine) px = pill(g, "TA VILLE", px, yy + 7, true, a) + 4;
        int rx = left + cw - 14;
        rx = rowStat(g, rx, yy, String.valueOf(t.plots), t.plots > 1 ? "parcelles" : "parcelle", a);
        rx = rowStat(g, rx - 18, yy, String.valueOf(t.residents), t.residents > 1 ? "habitants" : "habitant", a);
        String status = t.open ? "OUVERTE" : "SUR INVITATION";
        int pillX = rx - 18 - Ui.width(status, LABEL) - 10;
        pill(g, status, pillX, yy + 15, false, a);
        String sub = "Maire " + orDash(t.mayor) + "  ·  " + (t.nation != null ? t.nation : "Ville indépendante");
        Ui.draw(g, Ui.ellipsize(sub, BODY, pillX - 10 - tx), BODY, tx, yy + 23, Ui.alpha(Ui.MUTED, a));
        addListHit(left, y, cw, h, () -> openDetail(false, t.name));
        return y + h + 6;
    }

    // ------------------------------------------------------------------ Fiches détaillées

    private int renderNationDetail(GuiGraphics g, Snapshot s, int left, int cw, int y, float a, long now) {
        NationInfo n = nation(s, detail.name());
        if (n == null) return detailGone(g, left, cw, y, a);
        KingdomsData.Me me = s.me;
        y = backLink(g, "Royaumes", left, y, a);
        boolean mine = n.name.equals(me.nation);

        Ui.draw(g, n.name, DISPLAY, left, y, Ui.alpha(Ui.TEXT, a));
        int px = left + Ui.width(n.name, DISPLAY) + 8;
        if (n.tag != null) px = pill(g, n.tag, px, y + 1, false, a) + 4;
        if (mine) pill(g, "TON ROYAUME", px, y + 1, true, a);
        y += DISPLAY.height + 6;
        String sub = "Roi " + orDash(n.king) + "  ·  Capitale " + orDash(n.capital) + (n.founded > 0 ? "  ·  Fondé le " + date(n.founded) : "");
        Ui.draw(g, sub, BODY, left, y, Ui.alpha(Ui.MUTED, a));
        y += 20;

        int w4 = (cw - 3 * GAP) / 4;
        statCard(g, left, y, w4, "VILLES", String.valueOf(n.towns.size()), "", null, a, 0, now);
        statCard(g, left + (w4 + GAP), y, w4, "HABITANTS", String.valueOf(n.residents), "", null, a, 1, now);
        statCard(g, left + 2 * (w4 + GAP), y, w4, "TRÉSOR", n.bank == null ? "—" : amount(n.bank), n.bank == null || s.currency == null ? "" : s.currency, null, a, 2, now);
        statCard(g, left + 3 * (w4 + GAP), y, w4, "STATUT", n.open ? "Ouvert" : "Fermé", n.isPublic ? "Visites publiques" : "Visites privées", null, a, 3, now);
        y += 56;

        // Actions
        List<Btn> actions = new ArrayList<>();
        if (n.capital != null && (n.isPublic || mine)) actions.add(new Btn("Visiter la capitale", true, () -> run(Action.NATION_SPAWN, n.name)));
        if (me.nation == null && me.mayor && n.open) {
            actions.add(new Btn("Faire entrer " + me.town, actions.isEmpty(),
                    () -> confirm("Rejoindre " + n.name + " ?", me.town + " deviendra une ville du royaume " + de(n.name) + ".", "Rejoindre", Action.NATION_JOIN, n.name, false)));
        }
        if (mine && me.mayor && !(me.town != null && me.town.equals(n.capital))) {
            actions.add(new Btn("Quitter le royaume", false, () -> confirm("Quitter " + n.name + " ?", me.town + " deviendra une ville indépendante.", "Quitter", Action.NATION_LEAVE, "", true)));
        }
        y = buttonRow(g, actions, left, y, a);
        String hint = null;
        if (me.nation == null && !me.mayor) hint = me.town == null ? "Rejoins d'abord une ville : ce sont les villes qui forment les royaumes." : "Seul le maire de ta ville peut la faire entrer dans un royaume.";
        else if (me.nation == null && !n.open) hint = n.name + " n'accepte de nouvelles villes que sur invitation.";
        if (hint != null) {
            Ui.draw(g, hint, BODY, left, y + 4, Ui.alpha(Ui.FAINT, a));
            y += 16;
        }
        y += 16;

        if (n.board != null) {
            y = sectionTitle(g, "À PROPOS", left, y, a);
            y += Ui.paragraph(g, n.board, BODY, left, y, cw, Ui.alpha(Ui.mix(Ui.MUTED, Ui.TEXT, 0.5f), a), 3) + 16;
        }

        y = sectionTitle(g, "VILLES DU ROYAUME", left, y, a);
        List<String> towns = new ArrayList<>(n.towns);
        y = chips(g, towns, name -> name.equals(n.capital) ? "★ " + name : name, name -> openDetail(false, name), left, cw, y, a) + 16;

        if (!n.allies.isEmpty()) {
            y = sectionTitle(g, "ALLIÉS", left, y, a);
            y = chips(g, n.allies, name -> name, name -> openDetail(true, name), left, cw, y, a) + 16;
        }
        if (!n.enemies.isEmpty()) {
            y = sectionTitle(g, "ENNEMIS", left, y, a);
            y = chips(g, n.enemies, name -> name, name -> openDetail(true, name), left, cw, y, a) + 16;
        }
        return y;
    }

    private int renderTownDetail(GuiGraphics g, Snapshot s, int left, int cw, int y, float a, long now) {
        TownInfo t = town(s, detail.name());
        if (t == null) return detailGone(g, left, cw, y, a);
        KingdomsData.Me me = s.me;
        y = backLink(g, tab == Tab.NATIONS ? "Royaumes" : tab == Tab.HOME ? "Accueil" : "Villes", left, y, a);
        boolean mine = t.name.equals(me.town);

        Ui.draw(g, t.name, DISPLAY, left, y, Ui.alpha(Ui.TEXT, a));
        int px = left + Ui.width(t.name, DISPLAY) + 8;
        if (t.capital) px = pill(g, "CAPITALE", px, y + 1, false, a) + 4;
        if (mine) pill(g, "TA VILLE", px, y + 1, true, a);
        y += DISPLAY.height + 6;
        String sub = "Maire " + orDash(t.mayor) + "  ·  " + (t.nation != null ? "Royaume " + de(t.nation) : "Ville indépendante") + (t.founded > 0 ? "  ·  Fondée le " + date(t.founded) : "");
        Ui.draw(g, sub, BODY, left, y, Ui.alpha(Ui.MUTED, a));
        if (t.nation != null) {
            int nx = left + Ui.width("Maire " + orDash(t.mayor) + "  ·  Royaume " + de(t.nation), BODY) - Ui.width(t.nation, BODY);
            int nw = Ui.width(t.nation, BODY);
            boolean hov = visibleHover(nx, y - 2, nw, 12);
            if (hov) g.fill(nx, y + 9, nx + nw, y + 10, Ui.alpha(Ui.MUTED, a));
            String nationName = t.nation;
            addListHit(nx, y - 2, nw, 12, () -> openDetail(true, nationName));
        }
        y += 20;

        int w4 = (cw - 3 * GAP) / 4;
        statCard(g, left, y, w4, "HABITANTS", String.valueOf(t.residents), "", null, a, 0, now);
        statCard(g, left + (w4 + GAP), y, w4, "PARCELLES", String.valueOf(t.plots), "", null, a, 1, now);
        statCard(g, left + 2 * (w4 + GAP), y, w4, "TRÉSOR", t.bank == null ? "—" : amount(t.bank), t.bank == null || s.currency == null ? "" : s.currency, null, a, 2, now);
        statCard(g, left + 3 * (w4 + GAP), y, w4, "STATUT", t.open ? "Ouverte" : "Fermée", t.isPublic ? "Visites publiques" : "Visites privées", null, a, 3, now);
        y += 56;

        List<Btn> actions = new ArrayList<>();
        if (t.spawn != null && (t.isPublic || mine)) actions.add(new Btn(mine ? "Aller à ma ville" : "Se téléporter", true, () -> run(Action.TOWN_SPAWN, t.name)));
        if (me.town == null) {
            if (me.invites.contains(t.name)) {
                actions.add(new Btn("Accepter l'invitation", actions.isEmpty(), () -> confirm("Rejoindre " + t.name + " ?", "Tu deviendras citoyen " + de(t.name) + ".", "Rejoindre", Action.INVITE_ACCEPT, t.name, false)));
            } else if (t.open) {
                actions.add(new Btn("Rejoindre la ville", actions.isEmpty(), () -> confirm("Rejoindre " + t.name + " ?", "Tu deviendras citoyen " + de(t.name) + (t.nation != null ? " et sujet du royaume " + de(t.nation) : "") + ".", "Rejoindre", Action.TOWN_JOIN, t.name, false)));
            }
        }
        if (mine && !me.mayor) actions.add(new Btn("Quitter la ville", false, () -> confirm("Quitter " + t.name + " ?", "Tu perdras ta citoyenneté et l'accès à la ville.", "Quitter", Action.TOWN_LEAVE, "", true)));
        y = buttonRow(g, actions, left, y, a);
        String hint = null;
        if (me.town == null && !t.open && !me.invites.contains(t.name)) hint = t.name + " n'accepte de nouveaux habitants que sur invitation du maire.";
        else if (me.town != null && !mine) hint = "Tu fais déjà partie " + de(me.town) + ".";
        if (hint != null) {
            Ui.draw(g, hint, BODY, left, y + 4, Ui.alpha(Ui.FAINT, a));
            y += 16;
        }
        y += 16;

        if (t.board != null) {
            y = sectionTitle(g, "À PROPOS", left, y, a);
            y += Ui.paragraph(g, t.board, BODY, left, y, cw, Ui.alpha(Ui.mix(Ui.MUTED, Ui.TEXT, 0.5f), a), 3) + 16;
        }
        if (t.spawn != null) {
            y = sectionTitle(g, "POINT DE TÉLÉPORTATION", left, y, a);
            Ui.draw(g, "X " + t.spawn.x() + "   Y " + t.spawn.y() + "   Z " + t.spawn.z() + "   ·   " + t.spawn.world(), BODY, left, y, Ui.alpha(Ui.MUTED, a));
            y += 26;
        }
        y = sectionTitle(g, "HABITANTS (" + t.residents + ")", left, y, a);
        y = chips(g, t.residentNames, name -> name.equals(t.mayor) ? name + "  ·  maire" : name, null, left, cw, y, a);
        return y + 16;
    }

    private int detailGone(GuiGraphics g, int left, int cw, int y, float a) {
        y = backLink(g, "Retour", left, y, a);
        Ui.draw(g, "Cette fiche n'existe plus.", HEADING, left, y, Ui.alpha(Ui.TEXT, a));
        return y + 30;
    }

    // ------------------------------------------------------------------ Composants

    private record Btn(String label, boolean primary, Runnable action) {}

    private int buttonRow(GuiGraphics g, List<Btn> buttons, int x, int y, float a) {
        if (buttons.isEmpty()) return y;
        for (Btn b : buttons) x = button(g, b, x, y, a) + 6;
        return y + 24;
    }

    private void buttonRowRight(GuiGraphics g, List<Btn> buttons, int right, int y, float a) {
        int x = right;
        for (int i = buttons.size() - 1; i >= 0; i--) {
            Btn b = buttons.get(i);
            x -= Ui.width(b.label(), BODY_BOLD) + 24;
            button(g, b, x, y, a);
            x -= 6;
        }
    }

    private int button(GuiGraphics g, Btn b, int x, int y, float a) {
        int w = Ui.width(b.label(), BODY_BOLD) + 24;
        int h = 20;
        boolean hov = visibleHover(x, y, w, h);
        float ha = hoverAmount("btn:" + b.label() + x + "," + y, hov, 16);
        if (b.primary()) {
            Ui.roundRect(g, x, y - Math.round(ha), w, h, 6, Ui.alpha(Ui.mix(Ui.WHITE, 0xFFDADADA, ha * 0.6f), a));
            Ui.draw(g, b.label(), BODY_BOLD, x + 12, y + 6 - Math.round(ha), Ui.alpha(Ui.BLACK, a));
        } else {
            Ui.card(g, x, y - Math.round(ha), w, h, 6, Ui.alpha(Ui.mix(Ui.BG, Ui.SURFACE_2, ha), a), Ui.alpha(Ui.mix(Ui.BORDER_STRONG, 0x80FFFFFF, ha), a));
            Ui.draw(g, b.label(), BODY_BOLD, x + 12, y + 6 - Math.round(ha), Ui.alpha(Ui.TEXT, a));
        }
        addListHit(x, y, w, h, b.action());
        return x + w;
    }

    private void statCard(GuiGraphics g, int x, int y, int w, String label, String value, String sub, @Nullable Runnable onClick, float a, int index, long now) {
        float ra = a * rowAlpha(now, index);
        int h = 48;
        boolean clickable = onClick != null;
        boolean hov = clickable && visibleHover(x, y, w, h);
        float ha = hoverAmount("stat:" + label + x, hov, 16);
        Ui.card(g, x, y - Math.round(ha * 1.5f), w, h, 8, Ui.alpha(Ui.mix(Ui.SURFACE, Ui.SURFACE_2, ha), ra), Ui.alpha(Ui.mix(Ui.BORDER, Ui.BORDER_STRONG, ha), ra));
        int yy = y - Math.round(ha * 1.5f);
        int off = sub.isEmpty() ? 5 : 0;
        Ui.draw(g, label, LABEL, x + 12, yy + 9 + off, Ui.alpha(Ui.FAINT, ra));
        Ui.draw(g, Ui.ellipsize(value, HEADING, w - 24), HEADING, x + 12, yy + 20 + off, Ui.alpha(Ui.TEXT, ra));
        if (!sub.isEmpty()) Ui.draw(g, Ui.ellipsize(sub, LABEL, w - 24), LABEL, x + 12, yy + 35, Ui.alpha(Ui.MUTED, ra));
        if (clickable) addListHit(x, y, w, h, onClick);
    }

    private int rowStat(GuiGraphics g, int right, int y, String value, String label, float a) {
        int w = Math.max(Ui.width(value, HEADING), Ui.width(label, LABEL));
        Ui.drawRight(g, value, HEADING, right, y + 8, Ui.alpha(Ui.TEXT, a));
        Ui.drawRight(g, label, LABEL, right, y + 24, Ui.alpha(Ui.FAINT, a));
        return right - w;
    }

    private void badge(GuiGraphics g, int x, int y, String text, float a) {
        Ui.roundRect(g, x, y, 24, 24, 6, Ui.alpha(Ui.SURFACE_3, a));
        Ui.drawCentered(g, text, BODY_BOLD, x + 12, y + 8, Ui.alpha(Ui.TEXT, a));
    }

    private int pill(GuiGraphics g, String text, int x, int y, boolean strong, float a) {
        int w = Ui.width(text, LABEL) + 10;
        Ui.roundRect(g, x, y, w, 11, 5, Ui.alpha(strong ? Ui.WHITE : Ui.SURFACE_3, a));
        Ui.draw(g, text, LABEL, x + 5, y + 3, Ui.alpha(strong ? Ui.BLACK : Ui.MUTED, a));
        return x + w;
    }

    private int sectionTitle(GuiGraphics g, String text, int x, int y, float a) {
        Ui.draw(g, text, LABEL, x, y, Ui.alpha(Ui.FAINT, a));
        return y + 13;
    }

    private int backLink(GuiGraphics g, String to, int x, int y, float a) {
        String label = "←  " + to;
        int w = Ui.width(label, BODY_BOLD);
        boolean hov = visibleHover(x - 4, y - 3, w + 8, 14);
        float ha = hoverAmount("back", hov, 16);
        Ui.draw(g, label, BODY_BOLD, x - Math.round(ha * 2), y, Ui.alpha(Ui.mix(Ui.MUTED, Ui.TEXT, ha), a));
        addListHit(x - 4, y - 3, w + 8, 14, this::back);
        return y + 18;
    }

    private interface Label {
        String of(String name);
    }

    private interface Click {
        void on(String name);
    }

    private int chips(GuiGraphics g, List<String> names, Label label, @Nullable Click click, int left, int cw, int y, float a) {
        if (names.isEmpty()) {
            Ui.draw(g, "Aucun.", BODY, left, y, Ui.alpha(Ui.FAINT, a));
            return y + 14;
        }
        int x = left;
        for (String name : names) {
            String text = label.of(name);
            int w = Ui.width(text, BODY_BOLD) + 16;
            if (x + w > left + cw) {
                x = left;
                y += 22;
            }
            boolean hov = click != null && visibleHover(x, y, w, 18);
            float ha = hoverAmount("chip:" + name + y, hov, 16);
            Ui.card(g, x, y, w, 18, 9, Ui.alpha(Ui.mix(Ui.SURFACE, Ui.SURFACE_3, ha), a), Ui.alpha(Ui.mix(Ui.BORDER, Ui.BORDER_STRONG, ha), a));
            Ui.draw(g, text, BODY_BOLD, x + 8, y + 5, Ui.alpha(click != null ? Ui.TEXT : Ui.mix(Ui.MUTED, Ui.TEXT, 0.6f), a));
            if (click != null) addListHit(x, y, w, 18, () -> click.on(name));
            x += w + 5;
        }
        return y + 22;
    }

    // ------------------------------------------------------------------ Fenêtre et notifications

    private void renderDialog(GuiGraphics g, long now) {
        Dialog d = dialog;
        float p = Anim.progress(now, d.at, 260);
        g.fill(0, 0, width, height, Ui.alpha(0xB0000000, p));
        int w = Math.min(300, width - 40);
        int msgH = Ui.paragraphHeight(d.message, BODY, w - 32, 3);
        int h = 30 + HEADING.height + 8 + msgH + (d.input != null ? 30 : 0) + 40;
        int x = (width - w) / 2;
        int y = (height - h) / 2 + Math.round((1 - p) * 10);
        d.dialogHits.clear();
        Ui.card(g, x, y, w, h, 12, Ui.alpha(Ui.SURFACE, p), Ui.alpha(Ui.BORDER_STRONG, p));
        int cy = y + 20;
        Ui.draw(g, d.title, HEADING, x + 16, cy, Ui.alpha(Ui.TEXT, p));
        cy += HEADING.height + 8;
        cy += Ui.paragraph(g, d.message, BODY, x + 16, cy, w - 32, Ui.alpha(Ui.MUTED, p), 3);
        if (d.input != null) {
            cy += 6;
            Ui.card(g, x + 16, cy, w - 32, 22, 6, Ui.alpha(Ui.BG, p), Ui.alpha(Ui.BORDER_STRONG, p));
            d.input.setX(x + 24);
            d.input.setY(cy + 7);
            d.input.setWidth(w - 48);
            d.input.render(g, (int) mouseX, (int) mouseY, 0);
            cy += 24;
        }
        // Boutons
        int by = y + h - 32;
        String ok = d.confirm;
        int okW = Ui.width(ok, BODY_BOLD) + 24;
        int okX = x + w - 16 - okW;
        boolean okHov = Ui.inside(mouseX, mouseY, okX, by, okW, 20);
        Ui.roundRect(g, okX, by, okW, 20, 6, Ui.alpha(d.danger ? (okHov ? 0xFFFF7A7A : Ui.DANGER) : (okHov ? 0xFFDADADA : Ui.WHITE), p));
        Ui.draw(g, ok, BODY_BOLD, okX + 12, by + 6, Ui.alpha(Ui.BLACK, p));
        d.dialogHits.add(new Hit(okX, by, okW, 20, d::submit, false));
        String cancel = "Annuler";
        int caW = Ui.width(cancel, BODY_BOLD) + 24;
        int caX = okX - 6 - caW;
        boolean caHov = Ui.inside(mouseX, mouseY, caX, by, caW, 20);
        Ui.card(g, caX, by, caW, 20, 6, Ui.alpha(caHov ? Ui.SURFACE_2 : Ui.SURFACE, p), Ui.alpha(Ui.BORDER_STRONG, p));
        Ui.draw(g, cancel, BODY_BOLD, caX + 12, by + 6, Ui.alpha(Ui.TEXT, p));
        d.dialogHits.add(new Hit(caX, by, caW, 20, d::close, false));
    }

    private void renderToasts(GuiGraphics g, long now) {
        int y = height - 16;
        List<KingdomsClient.Toast> list = new ArrayList<>(KingdomsClient.toasts());
        for (int i = list.size() - 1; i >= 0; i--) {
            KingdomsClient.Toast t = list.get(i);
            long age = now - t.at();
            if (age > 4200) {
                KingdomsClient.toasts().remove(t);
                continue;
            }
            float in = Anim.easeOut(age / 220f);
            float out = 1f - Anim.clamp01((age - 3800) / 400f);
            float a = in * out;
            String text = Ui.ellipsize(t.text(), BODY_BOLD, Math.min(420, width - 60));
            int w = Ui.width(text, BODY_BOLD) + 28;
            int h = 22;
            int x = (width - w) / 2;
            int yy = y - h + Math.round((1 - in) * 8);
            if (t.ok()) {
                Ui.roundRect(g, x, yy, w, h, 11, Ui.alpha(Ui.WHITE, a));
                Ui.draw(g, text, BODY_BOLD, x + 14, yy + 7, Ui.alpha(Ui.BLACK, a));
            } else {
                Ui.card(g, x, yy, w, h, 11, Ui.alpha(Ui.SURFACE, a), Ui.alpha(Ui.DANGER, a));
                Ui.draw(g, text, BODY_BOLD, x + 14, yy + 7, Ui.alpha(0xFFFF9A9A, a));
            }
            y -= h + 6;
        }
    }

    // ------------------------------------------------------------------ Entrées

    @Override
    public boolean mouseClicked(MouseButtonEvent event, boolean doubleClick) {
        if (event.button() != 0) return super.mouseClicked(event, doubleClick);
        double mx = event.x();
        double my = event.y();
        if (dialog != null) {
            if (dialog.input != null && dialog.input.mouseClicked(event, doubleClick)) return true;
            for (Hit h : new ArrayList<>(dialog.dialogHits)) {
                if (Ui.inside(mx, my, h.x(), h.y(), h.w(), h.h())) {
                    playClick();
                    h.action().run();
                    return true;
                }
            }
            return true; // la fenêtre bloque le reste
        }
        if (search != null && search.visible && search.mouseClicked(event, doubleClick)) {
            setFocused(search);
            return true;
        }
        if (search != null) search.setFocused(false);
        for (int i = hits.size() - 1; i >= 0; i--) {
            Hit h = hits.get(i);
            if (h.clipped() && (my < clipTop || my > clipBottom)) continue;
            if (Ui.inside(mx, my, h.x(), h.y(), h.w(), h.h())) {
                playClick();
                h.action().run();
                return true;
            }
        }
        return super.mouseClicked(event, doubleClick);
    }

    @Override
    public boolean mouseScrolled(double mx, double my, double sx, double sy) {
        if (dialog != null) return true;
        scrollTarget = Math.max(0, Math.min(maxScroll, scrollTarget - (float) sy * 28));
        return true;
    }

    @Override
    public boolean keyPressed(KeyEvent event) {
        if (event.isEscape()) {
            if (dialog != null) dialog.close();
            else if (detail != null) back();
            else onClose();
            return true;
        }
        if (dialog != null && (event.key() == 257 || event.key() == 335)) { // Entrée
            dialog.submit();
            return true;
        }
        return super.keyPressed(event);
    }

    @Override
    public boolean charTyped(CharacterEvent event) {
        // Taper au clavier sur une liste commence une recherche.
        if (dialog == null && search != null && search.visible && !search.isFocused()) {
            setFocused(search);
            search.setFocused(true);
        }
        return super.charTyped(event);
    }

    // ------------------------------------------------------------------ Outils

    private void playClick() {
        minecraft.getSoundManager().play(net.minecraft.client.resources.sounds.SimpleSoundInstance.forUI(net.minecraft.sounds.SoundEvents.UI_BUTTON_CLICK.value(), 1.6f, 0.25f));
    }

    private float hoverAmount(String key, boolean hovered, float dt) {
        float v = Anim.approach(hover.getOrDefault(key, 0f), hovered && dialog == null ? 1f : 0f, dt, 70);
        hover.put(key, v);
        return v;
    }

    private boolean visibleHover(int x, int y, int w, int h) {
        return dialog == null && mouseY >= clipTop && mouseY <= clipBottom && Ui.inside(mouseX, mouseY, x, y, w, h);
    }

    private void addListHit(int x, int y, int w, int h, Runnable r) {
        hits.add(new Hit(x, y, w, h, r, true));
    }

    private float rowAlpha(long now, int index) {
        return Anim.progress(now, pageAt + index * 35L, 300);
    }

    private String query() {
        return search == null ? "" : search.getValue().trim().toLowerCase(Locale.ROOT);
    }

    private static <T> Predicate<T> matches(String q, java.util.function.Function<T, String> text) {
        return item -> q.isEmpty() || text.apply(item).toLowerCase(Locale.ROOT).contains(q);
    }

    private static @Nullable NationInfo nation(Snapshot s, @Nullable String name) {
        if (name == null) return null;
        for (NationInfo n : s.nations) if (n.name.equalsIgnoreCase(name)) return n;
        return null;
    }

    private static @Nullable TownInfo town(Snapshot s, @Nullable String name) {
        if (name == null) return null;
        for (TownInfo t : s.towns) if (t.name.equalsIgnoreCase(name)) return t;
        return null;
    }

    private static String initials(String name) {
        String clean = name.replaceAll("[^\\p{L}0-9 ]", "").trim();
        if (clean.isEmpty()) return "?";
        String[] parts = clean.split("\\s+");
        String out = parts.length > 1 ? "" + parts[0].charAt(0) + parts[parts.length - 1].charAt(0) : clean.substring(0, Math.min(2, clean.length()));
        return out.toUpperCase(Locale.ROOT);
    }

    /** « de Valoria », « d'Ostral ». */
    private static String de(@Nullable String name) {
        if (name == null || name.isEmpty()) return "de —";
        return "AEIOUYÂÉÈÊÎÏÔÛaeiouyâéèêîïôû".indexOf(name.charAt(0)) >= 0 ? "d'" + name : "de " + name;
    }

    private static String orDash(@Nullable String s) {
        return s == null ? "—" : s;
    }

    private static String date(long epochMs) {
        return DATE.format(Instant.ofEpochMilli(epochMs).atZone(ZoneId.systemDefault()));
    }

    private static String money(double amount, Snapshot s) {
        return amount(amount) + (s.currency != null ? " " + s.currency : "");
    }

    /** 48 250 ou 12,5 (espaces ordinaires : Montserrat n'a pas l'espace fine insécable). */
    private static String amount(double amount) {
        NumberFormat f = NumberFormat.getNumberInstance(Locale.FRENCH);
        f.setMaximumFractionDigits(amount >= 1000 ? 0 : 2);
        return f.format(amount).replace('\u202F', ' ').replace('\u00A0', ' ');
    }
}
