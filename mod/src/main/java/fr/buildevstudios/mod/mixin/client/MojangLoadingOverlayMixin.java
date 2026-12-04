package fr.buildevstudios.mod.mixin.client;

import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation;
import com.mojang.blaze3d.pipeline.RenderPipeline;
import fr.buildevstudios.mod.client.BuildevLoadingLogo;
import java.util.function.IntSupplier;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.LoadingOverlay;
import net.minecraft.client.renderer.texture.TextureManager;
import net.minecraft.resources.Identifier;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * Écran de rechargement des ressources (pack de ressources du serveur, changement de langue, F3+T…) :
 * fond noir et logo Buildev au lieu du logo Mojang sur fond rouge, sans barre de progression.
 * Le démarrage du jeu, lui, est géré par l'écran de NeoForge (thème écrit par le launcher).
 */
@Mixin(LoadingOverlay.class)
public abstract class MojangLoadingOverlayMixin {
    @Inject(method = "registerTextures", at = @At("TAIL"))
    private static void buildev$registerLogo(TextureManager textures, CallbackInfo ci) {
        textures.registerAndLoad(BuildevLoadingLogo.TEXTURE, new BuildevLoadingLogo.Texture());
    }

    @WrapOperation(method = "render", at = @At(value = "INVOKE", target = "Ljava/util/function/IntSupplier;getAsInt()I"))
    private int buildev$blackBackground(IntSupplier color, Operation<Integer> original) {
        return 0xFF000000;
    }

    @WrapOperation(method = "render", at = @At(value = "INVOKE",
            target = "Lnet/minecraft/client/gui/GuiGraphics;blit(Lcom/mojang/blaze3d/pipeline/RenderPipeline;Lnet/minecraft/resources/Identifier;IIFFIIIIIII)V"))
    private void buildev$logo(GuiGraphics graphics, RenderPipeline pipeline, Identifier texture, int x, int y, float u, float v,
            int width, int height, int uWidth, int vHeight, int textureWidth, int textureHeight, int color, Operation<Void> original) {
        // Le logo Mojang est dessiné en deux moitiés : on dessine le nôtre à la place de la première.
        if (u < 0f) BuildevLoadingLogo.draw(graphics, color);
    }

    @Inject(method = "drawProgressBar", at = @At("HEAD"), cancellable = true)
    private void buildev$noProgressBar(GuiGraphics graphics, int minX, int minY, int maxX, int maxY, float alpha, CallbackInfo ci) {
        ci.cancel();
    }
}
