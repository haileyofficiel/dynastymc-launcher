package fr.buildevstudios.mod.mixin.client;

import fr.buildevstudios.mod.client.LoadingScreenRenderer;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.ConnectScreen;
import net.minecraft.client.gui.screens.LevelLoadingScreen;
import net.minecraft.client.gui.screens.Screen;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * Remplace l'affichage des écrans de connexion et de chargement du terrain.
 * On intercepte directement leur méthode de dessin : elle est aussi appelée par l'écran de
 * chargement de NeoForge pendant son fondu, sans passer par les événements d'écran.
 */
@Mixin({ ConnectScreen.class, LevelLoadingScreen.class })
public abstract class LoadingScreensMixin {
    @Inject(method = "render", at = @At("HEAD"), cancellable = true)
    private void buildev$render(GuiGraphics graphics, int mouseX, int mouseY, float partialTick, CallbackInfo ci) {
        if (LoadingScreenRenderer.render((Screen) (Object) this, graphics)) ci.cancel();
    }
}
