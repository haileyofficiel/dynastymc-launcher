package fr.buildevstudios.mod.client.ui;

import fr.buildevstudios.mod.BuildevMod;
import java.util.List;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.components.EditBox;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.FontDescription;
import net.minecraft.network.chat.Style;
import net.minecraft.resources.Identifier;
import net.minecraft.util.ARGB;
import net.minecraft.util.FormattedCharSequence;
import net.minecraft.util.Mth;

/**
 * Petite boîte à outils pour des interfaces « web » dans Minecraft : polices Montserrat,
 * rectangles arrondis, texte coupé ou sur plusieurs lignes, couleurs avec transparence.
 */
public final class Ui {
    private Ui() {}

    // Palette noir et blanc (la même que le launcher).
    public static final int BG = 0xFF050505;
    public static final int SURFACE = 0xFF0E0E0E;
    public static final int SURFACE_2 = 0xFF161616;
    public static final int SURFACE_3 = 0xFF202020;
    public static final int BORDER = 0x1FFFFFFF;
    public static final int BORDER_STRONG = 0x40FFFFFF;
    public static final int TEXT = 0xFFF7F7F7;
    public static final int MUTED = 0xFF8C8C8C;
    public static final int FAINT = 0xFF555555;
    public static final int WHITE = 0xFFFFFFFF;
    public static final int BLACK = 0xFF000000;
    public static final int DANGER = 0xFFFF6464;

    /** Polices de l'interface. */
    public enum Type {
        DISPLAY("display", 12),
        HEADING("heading", 8),
        BODY("body", 7),
        BODY_BOLD("body_bold", 7),
        LABEL("label", 5);

        final Style style;
        /** Hauteur de ligne approximative, en pixels d'interface. */
        public final int height;

        Type(String font, int height) {
            this.style = Style.EMPTY.withFont(new FontDescription.Resource(Identifier.fromNamespaceAndPath(BuildevMod.MOD_ID, font)));
            this.height = height;
        }
    }

    public static Font font() {
        return Minecraft.getInstance().font;
    }

    public static Component text(String s, Type type) {
        return Component.literal(s).withStyle(type.style);
    }

    public static int width(String s, Type type) {
        return font().width(text(s, type));
    }

    /** Applique une transparence (0 à 1) à une couleur ARGB. */
    public static int alpha(int color, float alpha) {
        int a = Math.round(ARGB.alpha(color) * Mth.clamp(alpha, 0f, 1f));
        return ARGB.color(a, color);
    }

    /** Mélange deux couleurs (t = 0 : a, t = 1 : b). */
    public static int mix(int a, int b, float t) {
        return ARGB.srgbLerp(Mth.clamp(t, 0f, 1f), a, b);
    }

    public static void draw(GuiGraphics g, String s, Type type, int x, int y, int color) {
        if (ARGB.alpha(color) < 8 || s.isEmpty()) return;
        g.drawString(font(), text(s, type), x, y, color, false);
    }

    public static void drawCentered(GuiGraphics g, String s, Type type, int cx, int y, int color) {
        draw(g, s, type, cx - width(s, type) / 2, y, color);
    }

    public static void drawRight(GuiGraphics g, String s, Type type, int right, int y, int color) {
        draw(g, s, type, right - width(s, type), y, color);
    }

    /** Coupe le texte avec « … » s'il dépasse la largeur donnée. */
    public static String ellipsize(String s, Type type, int maxWidth) {
        if (width(s, type) <= maxWidth) return s;
        String dots = "…";
        int end = s.length();
        while (end > 0 && width(s.substring(0, end) + dots, type) > maxWidth) end--;
        return s.substring(0, end).stripTrailing() + dots;
    }

    /** Texte sur plusieurs lignes ; renvoie la hauteur occupée. */
    public static int paragraph(GuiGraphics g, String s, Type type, int x, int y, int maxWidth, int color, int lineGap) {
        List<FormattedCharSequence> lines = font().split(text(s, type), maxWidth);
        int lh = type.height + lineGap;
        for (int i = 0; i < lines.size(); i++) {
            if (ARGB.alpha(color) >= 8) g.drawString(font(), lines.get(i), x, y + i * lh, color, false);
        }
        return lines.size() * lh;
    }

    public static int paragraphHeight(String s, Type type, int maxWidth, int lineGap) {
        return font().split(text(s, type), maxWidth).size() * (type.height + lineGap);
    }

    /** Rectangle aux coins arrondis. */
    public static void roundRect(GuiGraphics g, int x, int y, int w, int h, int r, int color) {
        if (w <= 0 || h <= 0 || ARGB.alpha(color) == 0) return;
        r = Math.min(r, Math.min(w, h) / 2);
        if (r <= 0) {
            g.fill(x, y, x + w, y + h, color);
            return;
        }
        g.fill(x, y + r, x + w, y + h - r, color);
        for (int i = 0; i < r; i++) {
            double dy = r - i - 0.5;
            int inset = r - (int) Math.round(Math.sqrt(r * r - dy * dy));
            g.fill(x + inset, y + i, x + w - inset, y + i + 1, color);
            g.fill(x + inset, y + h - i - 1, x + w - inset, y + h - i, color);
        }
    }

    /** Rectangle arrondi avec bordure. */
    public static void card(GuiGraphics g, int x, int y, int w, int h, int r, int fill, int border) {
        roundRect(g, x, y, w, h, r, border);
        roundRect(g, x + 1, y + 1, w - 2, h - 2, Math.max(0, r - 1), fill);
    }

    /** Petite loupe (le glyphe ⌕ manque dans Montserrat). */
    public static void searchIcon(GuiGraphics g, int x, int y, int color) {
        g.fill(x + 1, y, x + 5, y + 1, color);
        g.fill(x + 1, y + 5, x + 5, y + 6, color);
        g.fill(x, y + 1, x + 1, y + 5, color);
        g.fill(x + 5, y + 1, x + 6, y + 5, color);
        g.fill(x + 5, y + 5, x + 6, y + 6, color);
        g.fill(x + 6, y + 6, x + 7, y + 7, color);
        g.fill(x + 7, y + 7, x + 8, y + 8, color);
    }

    /** Champ de saisie sans bordure, en Montserrat. */
    public static void styleInput(EditBox box, String hint) {
        box.setBordered(false);
        box.setTextShadow(false);
        box.setTextColor(TEXT);
        box.addFormatter((s, pos) -> FormattedCharSequence.forward(s, Type.BODY.style));
        box.setHint(Component.literal(hint).withStyle(Type.BODY.style).withColor(FAINT));
    }

    public static boolean inside(double mx, double my, int x, int y, int w, int h) {
        return mx >= x && my >= y && mx < x + w && my < y + h;
    }
}
