package fr.buildevstudios.mod.client.ui;

import net.minecraft.util.Mth;

/** Fonctions d'animation : courbes d'accélération et lissage indépendant du nombre d'images par seconde. */
public final class Anim {
    private Anim() {}

    public static float clamp01(float t) {
        return Mth.clamp(t, 0f, 1f);
    }

    /** Démarre vite et ralentit en douceur. */
    public static float easeOut(float t) {
        float u = 1f - clamp01(t);
        return 1f - u * u * u;
    }

    public static float easeInOut(float t) {
        t = clamp01(t);
        return t < 0.5f ? 4f * t * t * t : 1f - (float) Math.pow(-2f * t + 2f, 3) / 2f;
    }

    /** Progression d'une animation lancée à « start » et durant « duration » ms. */
    public static float progress(long now, long start, float duration) {
        return easeOut((now - start) / duration);
    }

    /** Rapproche une valeur de sa cible (lissage exponentiel, ~« ms » pour faire l'essentiel du chemin). */
    public static float approach(float current, float target, float dtMs, float ms) {
        float k = 1f - (float) Math.exp(-dtMs / Math.max(1f, ms));
        float next = current + (target - current) * k;
        return Math.abs(target - next) < 0.001f ? target : next;
    }
}
