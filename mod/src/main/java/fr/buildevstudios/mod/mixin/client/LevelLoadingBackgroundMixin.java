package fr.buildevstudios.mod.mixin.client;

import fr.buildevstudios.mod.client.LoadingScreenRenderer;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.LevelLoadingScreen;
import net.minecraft.client.gui.screens.Screen;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Pas de panorama flouté derrière notre écran noir (inutile et coûteux). */
@Mixin(LevelLoadingScreen.class)
public abstract class LevelLoadingBackgroundMixin {
    @Inject(method = "renderBackground", at = @At("HEAD"), cancellable = true)
    private void buildev$background(GuiGraphics graphics, int mouseX, int mouseY, float partialTick, CallbackInfo ci) {
        if (LoadingScreenRenderer.handles((Screen) (Object) this)) ci.cancel();
    }
}
