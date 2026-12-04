package fr.buildevstudios.mod.client;

import com.mojang.blaze3d.platform.NativeImage;
import fr.buildevstudios.mod.BuildevMod;
import java.io.IOException;
import java.io.InputStream;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.client.renderer.texture.MipmapStrategy;
import net.minecraft.client.renderer.texture.ReloadableTexture;
import net.minecraft.client.renderer.texture.TextureContents;
import net.minecraft.client.resources.metadata.texture.TextureMetadataSection;
import net.minecraft.resources.Identifier;
import net.minecraft.server.packs.resources.ResourceManager;

/**
 * Logo Buildev de l'écran de rechargement des ressources (à la place du logo Mojang sur fond rouge).
 * Comme le logo Mojang, la texture est lue directement dans le mod : elle reste disponible pendant
 * que Minecraft recharge ses ressources.
 */
public final class BuildevLoadingLogo {
    private BuildevLoadingLogo() {}

    public static final Identifier TEXTURE = Identifier.fromNamespaceAndPath(BuildevMod.MOD_ID, "loading_logo");
    private static final String FILE = "/assets/buildev/textures/gui/logo.png";
    private static final int LOGO_W = 1200;
    private static final int LOGO_H = 378;

    /** Même taille et même place que le logo du chargement de NeoForge et du chargement du terrain. */
    public static void draw(GuiGraphics g, int color) {
        int width = g.guiWidth();
        int height = g.guiHeight();
        int logoW = Math.round(width * 400f / 854f);
        int logoH = Math.round(logoW * (float) LOGO_H / LOGO_W);
        g.blit(RenderPipelines.GUI_TEXTURED, TEXTURE, (width - logoW) / 2, (height - logoH) / 2, 0f, 0f, logoW, logoH, LOGO_W, LOGO_H, LOGO_W, LOGO_H, color);
    }

    public static final class Texture extends ReloadableTexture {
        public Texture() {
            super(TEXTURE);
        }

        @Override
        public TextureContents loadContents(ResourceManager resources) throws IOException {
            try (InputStream in = BuildevLoadingLogo.class.getResourceAsStream(FILE)) {
                if (in == null) throw new IOException("Logo introuvable dans le mod : " + FILE);
                return new TextureContents(NativeImage.read(in), new TextureMetadataSection(true, true, MipmapStrategy.MEAN, 0.0F));
            }
        }
    }
}
