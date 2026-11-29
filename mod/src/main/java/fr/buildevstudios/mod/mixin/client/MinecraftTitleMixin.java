package fr.buildevstudios.mod.mixin.client;

import fr.buildevstudios.mod.client.ClientSettings;
import net.minecraft.client.Minecraft;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** Titre de la fenêtre du jeu : le nom du serveur au lieu de « Minecraft 1.21.11 - Multijoueur ». */
@Mixin(Minecraft.class)
public abstract class MinecraftTitleMixin {
    @Inject(method = "createTitle", at = @At("HEAD"), cancellable = true)
    private void buildev$customTitle(CallbackInfoReturnable<String> cir) {
        ClientSettings.windowTitle().ifPresent(cir::setReturnValue);
    }
}
