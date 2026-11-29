package fr.buildevstudios.mod.mixin.client;

import com.mojang.blaze3d.platform.IconSet;
import com.mojang.blaze3d.platform.MacosUtil;
import com.mojang.blaze3d.platform.NativeImage;
import com.mojang.blaze3d.platform.Window;
import fr.buildevstudios.mod.BuildevMod;
import fr.buildevstudios.mod.client.ClientSettings;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Optional;
import net.minecraft.server.packs.PackResources;
import org.lwjgl.glfw.GLFW;
import org.lwjgl.glfw.GLFWImage;
import org.lwjgl.system.MemoryStack;
import org.lwjgl.system.MemoryUtil;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Icône de la fenêtre du jeu : celle du serveur, transmise par le launcher. */
@Mixin(Window.class)
public abstract class WindowIconMixin {
    @Shadow @Final private long handle;

    @Inject(method = "setIcon", at = @At("HEAD"), cancellable = true)
    private void buildev$customIcon(PackResources resources, IconSet iconSet, CallbackInfo ci) {
        Optional<Path> icon = ClientSettings.windowIcon();
        if (icon.isEmpty()) return;
        try {
            int platform = GLFW.glfwGetPlatform();
            if (platform == GLFW.GLFW_PLATFORM_COCOA) {
                MacosUtil.loadIcon(() -> Files.newInputStream(icon.get()));
            } else if (platform == GLFW.GLFW_PLATFORM_WIN32 || platform == GLFW.GLFW_PLATFORM_X11) {
                try (InputStream in = Files.newInputStream(icon.get());
                     NativeImage image = NativeImage.read(in);
                     MemoryStack stack = MemoryStack.stackPush()) {
                    ByteBuffer pixels = MemoryUtil.memAlloc(image.getWidth() * image.getHeight() * 4);
                    try {
                        pixels.asIntBuffer().put(image.getPixelsABGR());
                        GLFWImage.Buffer buffer = GLFWImage.malloc(1, stack);
                        buffer.position(0).width(image.getWidth()).height(image.getHeight()).pixels(pixels);
                        GLFW.glfwSetWindowIcon(this.handle, buffer.position(0));
                    } finally {
                        MemoryUtil.memFree(pixels);
                    }
                }
            } else {
                return; // Wayland : pas d'icône de fenêtre, comportement normal.
            }
            ci.cancel();
        } catch (Exception e) {
            BuildevMod.LOGGER.warn("Icône personnalisée illisible, icône par défaut utilisée", e);
        }
    }
}
