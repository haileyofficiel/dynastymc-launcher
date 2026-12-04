package fr.buildevstudios.mod.client;

import fr.buildevstudios.mod.BuildevMod;
import fr.buildevstudios.mod.mixin.client.ConnectScreenAccessor;
import fr.buildevstudios.mod.mixin.client.LevelLoadingScreenAccessor;
import java.util.Locale;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.ConnectScreen;
import net.minecraft.client.gui.screens.LevelLoadingScreen;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.multiplayer.LevelLoadTracker;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.FontDescription;
import net.minecraft.network.chat.Style;
import net.minecraft.resources.Identifier;
import net.minecraft.util.ARGB;
import net.minecraft.util.Mth;
import net.minecraft.util.Util;

/**
 * Écrans de connexion et de chargement du terrain aux couleurs de Buildev Studios :
 * fond noir, logo au centre, étape en cours en dessous (police Montserrat) et barre animée.
 * Le texte et la barre apparaissent en fondu ; le logo reste fixe pour enchaîner avec l'écran NeoForge.
 * Les écrans de Minecraft continuent de fonctionner normalement : seul leur affichage est remplacé.
 */
public final class LoadingScreenRenderer {
    private static final Identifier LOGO = Identifier.fromNamespaceAndPath(BuildevMod.MOD_ID, "textures/gui/logo.png");
    private static final int LOGO_W = 1200;
    private static final int LOGO_H = 378;
    private static final Style TITLE_FONT = Style.EMPTY.withFont(new FontDescription.Resource(Identifier.fromNamespaceAndPath(BuildevMod.MOD_ID, "title")));

    // Durées des animations (ms).
    private static final float FADE_IN = 700f;
    private static final float TEXT_FADE = 260f;
    private static final float INDETERMINATE_CYCLE = 1600f;

    /** Moment où l'écran de chargement est apparu (on garde la même animation d'un écran à l'autre). */
    private static long shownAt = -1;
    private static long lastFrame = -1;
    private static String text = "";
    private static String previousText = "";
    private static long textChangedAt = 0;
    private static float displayedProgress = 0f;

    private LoadingScreenRenderer() {}

    /** Vrai si cet écran est affiché par Buildev (connexion, ou chargement hors voyage par portail). */
    public static boolean handles(Screen screen) {
        if (screen instanceof ConnectScreen) return true;
        // Les voyages par portail gardent l'animation de Minecraft.
        return screen instanceof LevelLoadingScreen loading
                && ((LevelLoadingScreenAccessor) loading).buildev$getReason() == LevelLoadingScreen.Reason.OTHER;
    }

    /** Dessine l'écran à la place de Minecraft ; renvoie faux si l'écran n'est pas concerné. */
    public static boolean render(Screen screen, GuiGraphics graphics) {
        if (!handles(screen)) return false;
        String status;
        float progress = -1f; // -1 : progression inconnue (barre animée)
        if (screen instanceof ConnectScreen connect) {
            status = ((ConnectScreenAccessor) connect).buildev$getStatus().getString();
        } else {
            status = Component.translatable("multiplayer.downloadingTerrain").getString();
            LevelLoadTracker tracker = ((LevelLoadingScreenAccessor) screen).buildev$getLoadTracker();
            if (tracker.hasProgress()) progress = Mth.clamp(tracker.serverProgress(), 0f, 1f);
        }
        render(graphics, screen.width, screen.height, status, progress);
        return true;
    }

    private static float easeOutCubic(float t) {
        float u = 1f - Mth.clamp(t, 0f, 1f);
        return 1f - u * u * u;
    }

    private static String clean(String raw) {
        // Les textes de Minecraft finissent par « … » : on les retire, la barre animée suffit.
        return raw.replace("…", "").replace("...", "").trim().toUpperCase(Locale.ROOT);
    }

    private static void render(GuiGraphics g, int width, int height, String rawStatus, float progress) {
        long now = Util.getMillis();
        if (shownAt < 0 || now - lastFrame > 2000) {
            // Nouveau chargement : on relance l'animation d'apparition.
            shownAt = now;
            text = "";
            displayedProgress = 0f;
        }
        float dt = lastFrame < 0 ? 0f : Math.min(100f, now - lastFrame);
        lastFrame = now;

        String status = clean(rawStatus);
        if (!status.equals(text)) {
            previousText = text;
            text = status;
            textChangedAt = now;
        }

        Font font = Minecraft.getInstance().font;
        float appear = easeOutCubic((now - shownAt) / FADE_IN);

        g.fill(0, 0, width, height, 0xFF000000);

        // Logo à la même taille et à la même place que sur l'écran de chargement de NeoForge
        // (400 unités sur 854, centré) : le passage d'un écran à l'autre est invisible.
        int logoW = Math.round(width * 400f / 854f);
        int logoH = Math.round(logoW * (float) LOGO_H / LOGO_W);
        int logoX = (width - logoW) / 2;
        int logoY = (height - logoH) / 2;
        g.blit(RenderPipelines.GUI_TEXTURED, LOGO, logoX, logoY, 0f, 0f, logoW, logoH, LOGO_W, LOGO_H, LOGO_W, LOGO_H, -1);

        // Étape en cours : fondu enchaîné quand elle change.
        int textY = logoY + logoH + 14 + Math.round((1f - appear) * 6f);
        float change = easeOutCubic((now - textChangedAt) / TEXT_FADE);
        if (!previousText.isEmpty() && change < 1f) {
            drawCentered(g, font, previousText, width / 2, textY - Math.round(change * 4f), 0.55f * appear * (1f - change));
        }
        drawCentered(g, font, text, width / 2, textY + Math.round((1f - change) * 4f), 0.85f * appear * change);

        // Barre fine sous le texte.
        int barW = Math.min(150, Math.round(logoW * 0.6f));
        int barX = (width - barW) / 2;
        int barY = textY + font.lineHeight + 10;
        g.fill(barX, barY, barX + barW, barY + 1, ARGB.white(0.14f * appear));
        if (progress >= 0f) {
            // Progression réelle, lissée pour avancer sans à-coups.
            displayedProgress += (progress - displayedProgress) * Math.min(1f, dt / 180f);
            g.fill(barX, barY, barX + Math.round(barW * displayedProgress), barY + 1, ARGB.white(0.9f * appear));
        } else {
            // Progression inconnue : un segment glisse d'un bord à l'autre avec un mouvement doux.
            float t = ((now - shownAt) % (long) INDETERMINATE_CYCLE) / INDETERMINATE_CYCLE;
            float eased = (1f - Mth.cos(t * Mth.PI)) / 2f;
            int seg = Math.round(barW * 0.32f);
            int start = barX - seg + Math.round(eased * (barW + seg));
            int from = Math.max(barX, start);
            int to = Math.min(barX + barW, start + seg);
            if (to > from) g.fill(from, barY, to, barY + 1, ARGB.white(0.9f * appear));
        }
    }

    private static void drawCentered(GuiGraphics g, Font font, String s, int centerX, int y, float alpha) {
        if (s.isEmpty() || alpha <= 0.02f) return;
        Component c = Component.literal(s).withStyle(TITLE_FONT);
        g.drawString(font, c, centerX - font.width(c) / 2, y, ARGB.white(alpha), false);
    }
}
