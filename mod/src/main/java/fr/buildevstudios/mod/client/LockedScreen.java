package fr.buildevstudios.mod.client;

import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.components.MultiLineTextWidget;
import net.minecraft.client.gui.components.StringWidget;
import net.minecraft.client.gui.layouts.FrameLayout;
import net.minecraft.client.gui.layouts.LinearLayout;
import net.minecraft.client.gui.screens.ConnectScreen;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.options.OptionsScreen;
import net.minecraft.client.multiplayer.ServerData;
import net.minecraft.client.multiplayer.resolver.ServerAddress;
import net.minecraft.network.chat.Component;
import net.minecraft.ChatFormatting;
import org.jspecify.annotations.Nullable;

/**
 * Remplace le menu principal : le joueur peut seulement rejoindre le serveur du studio,
 * ouvrir les options ou quitter le jeu.
 */
public final class LockedScreen extends Screen {
    /** Connexion automatique, une seule fois au démarrage du jeu. */
    private static boolean autoConnectDone;

    private final @Nullable Component problem;
    private final @Nullable Component reason;
    private final LinearLayout layout = LinearLayout.vertical();

    /**
     * @param problem titre de l'erreur (ex. « Connexion perdue »), ou null au démarrage
     * @param reason  détail renvoyé par le serveur, ou null
     */
    public LockedScreen(@Nullable Component problem, @Nullable Component reason) {
        super(Component.literal(ClientSettings.serverName()));
        this.problem = problem;
        this.reason = reason;
    }

    @Override
    protected void init() {
        this.layout.defaultCellSetting().alignHorizontallyCenter().padding(4);
        this.layout.addChild(new StringWidget(this.title.copy().withStyle(ChatFormatting.BOLD), this.font));

        if (this.problem != null) {
            this.layout.addChild(new StringWidget(this.problem.copy().withStyle(ChatFormatting.RED), this.font));
        }
        if (this.reason != null) {
            this.layout.addChild(new MultiLineTextWidget(this.reason, this.font).setMaxWidth(this.width - 60).setCentered(true));
        }
        this.layout.defaultCellSetting().padding(3);
        this.layout.addChild(new StringWidget(Component.empty(), this.font));

        Component joinLabel = this.problem == null
                ? Component.translatable("buildev.join", ClientSettings.serverName())
                : Component.translatable("buildev.reconnect");
        this.layout.addChild(Button.builder(joinLabel, b -> this.connect()).width(220).build());
        this.layout.addChild(Button.builder(Component.translatable("menu.options"), b -> this.minecraft.setScreen(new OptionsScreen(this, this.minecraft.options))).width(220).build());
        this.layout.addChild(Button.builder(Component.translatable("buildev.quit_game"), b -> BuildevClient.quitGame()).width(220).build());

        this.layout.arrangeElements();
        this.layout.visitWidgets(this::addRenderableWidget);
        this.repositionElements();

        if (!autoConnectDone && this.problem == null) {
            autoConnectDone = true;
            this.minecraft.execute(this::connect);
        }
    }

    private void connect() {
        String address = ClientSettings.server().orElseThrow();
        ServerData data = new ServerData(ClientSettings.serverName(), address, ServerData.Type.OTHER);
        ConnectScreen.startConnecting(this, this.minecraft, ServerAddress.parseString(address), data, false, null);
    }

    @Override
    protected void repositionElements() {
        FrameLayout.centerInRectangle(this.layout, this.getRectangle());
    }

    @Override
    public boolean shouldCloseOnEsc() {
        return false;
    }
}
