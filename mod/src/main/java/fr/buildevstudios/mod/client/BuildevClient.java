package fr.buildevstudios.mod.client;

import com.mojang.realmsclient.RealmsMainScreen;
import fr.buildevstudios.mod.BuildevMod;
import fr.buildevstudios.mod.mixin.client.DisconnectedScreenAccessor;
import fr.buildevstudios.mod.mixin.client.PauseScreenAccessor;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.screens.ConfirmLinkScreen;
import java.util.List;
import net.minecraft.client.gui.screens.DisconnectedScreen;
import net.minecraft.client.gui.screens.PauseScreen;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.ShareToLanScreen;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.client.gui.screens.multiplayer.JoinMultiplayerScreen;
import net.minecraft.client.gui.screens.worldselection.CreateWorldScreen;
import net.minecraft.client.gui.screens.worldselection.SelectWorldScreen;
import net.minecraft.network.chat.Component;
import net.neoforged.api.distmarker.Dist;
import net.neoforged.fml.common.Mod;
import net.neoforged.neoforge.client.event.ScreenEvent;
import net.neoforged.neoforge.common.NeoForge;

/**
 * Côté joueur : le jeu lancé par le launcher ne donne accès qu'au serveur du studio.
 * <ul>
 *   <li>Le menu principal, le solo, le multijoueur et Realms sont remplacés par {@link LockedScreen}.</li>
 *   <li>Dans le menu Échap, « Se déconnecter » devient « Quitter le jeu ».</li>
 *   <li>Après une déconnexion, le joueur peut seulement se reconnecter ou quitter.</li>
 * </ul>
 */
@Mod(value = BuildevMod.MOD_ID, dist = Dist.CLIENT)
public final class BuildevClient {
    /** Vrai quand le joueur a demandé à quitter : on laisse alors le jeu se fermer normalement. */
    static volatile boolean quitting;

    public BuildevClient(net.neoforged.bus.api.IEventBus modBus) {
        // Interface des royaumes (/royaumes, /villes, touche K) : disponible même hors du serveur du studio.
        KingdomsClient.register(modBus);
        if (!ClientSettings.locked()) {
            BuildevMod.LOGGER.info("Aucun serveur transmis par le launcher : jeu non verrouillé");
            return;
        }
        NeoForge.EVENT_BUS.addListener(ScreenEvent.Opening.class, BuildevClient::onScreenOpening);
        NeoForge.EVENT_BUS.addListener(ScreenEvent.Init.Post.class, BuildevClient::onScreenInit);
        // Pas de tutoriel « Bougez avec Z, Q, S et D » par-dessus les interfaces du serveur.
        NeoForge.EVENT_BUS.addListener(net.neoforged.neoforge.client.event.ClientPlayerNetworkEvent.LoggingIn.class,
                e -> Minecraft.getInstance().getTutorial().setStep(net.minecraft.client.tutorial.TutorialSteps.NONE));
    }

    public static void quitGame() {
        quitting = true;
        Minecraft.getInstance().stop();
    }

    private static boolean isForbidden(Screen screen) {
        return screen instanceof TitleScreen
                || screen instanceof JoinMultiplayerScreen
                || screen instanceof SelectWorldScreen
                || screen instanceof CreateWorldScreen
                || screen instanceof RealmsMainScreen
                || screen instanceof ShareToLanScreen;
    }

    private static void onScreenOpening(ScreenEvent.Opening event) {
        if (quitting) return;
        Screen next = event.getNewScreen();
        if (next instanceof DisconnectedScreen disconnected) {
            Component reason = ((DisconnectedScreenAccessor) disconnected).buildev$getDetails().reason();
            event.setNewScreen(new LockedScreen(disconnected.getTitle(), reason));
        } else if (isForbidden(next)) {
            event.setNewScreen(new LockedScreen(null, null));
        }
    }

    private static void onScreenInit(ScreenEvent.Init.Post event) {
        if (!(event.getScreen() instanceof PauseScreen pause)) return;
        Button disconnect = ((PauseScreenAccessor) pause).buildev$getDisconnectButton();
        if (disconnect == null) return;
        Button quit = Button.builder(Component.translatable("buildev.quit_game"), b -> quitGame())
                .bounds(disconnect.getX(), disconnect.getY(), disconnect.getWidth(), disconnect.getHeight())
                .build();
        event.removeListener(disconnect);
        event.addListener(quit);
        addMenuLinks(event, pause, quit);
    }

    /** Ligne de boutons (Discord, site, boutique…) sous le menu Échap, définie dans servers.json. */
    private static void addMenuLinks(ScreenEvent.Init.Post event, PauseScreen pause, Button quit) {
        List<ClientSettings.MenuLink> links = ClientSettings.menuLinks();
        if (links.isEmpty()) return;
        int left = Integer.MAX_VALUE;
        int right = Integer.MIN_VALUE;
        int bottom = quit.getBottom();
        for (var listener : event.getListenersList()) {
            if (listener instanceof AbstractWidget w && w.visible) {
                left = Math.min(left, w.getX());
                right = Math.max(right, w.getRight());
                bottom = Math.max(bottom, w.getBottom());
            }
        }
        int gap = 4;
        int total = right - left;
        int width = (total - gap * (links.size() - 1)) / links.size();
        int y = Math.min(bottom + 8, pause.height - 24);
        for (int i = 0; i < links.size(); i++) {
            ClientSettings.MenuLink link = links.get(i);
            event.addListener(Button.builder(Component.literal(link.label()), ConfirmLinkScreen.confirmLink(pause, link.uri()))
                    .bounds(left + i * (width + gap), y, width, 20)
                    .build());
        }
    }
}
