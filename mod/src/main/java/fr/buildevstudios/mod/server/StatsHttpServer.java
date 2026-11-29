package fr.buildevstudios.mod.server;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import fr.buildevstudios.mod.BuildevMod;
import java.io.IOException;
import java.io.OutputStream;
import java.io.UncheckedIOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.Identifier;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.stats.ServerStatsCounter;
import net.minecraft.stats.Stats;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.storage.LevelResource;

/**
 * Petit serveur HTTP en lecture seule : GET /stats/&lt;uuid&gt; renvoie les statistiques du joueur en JSON.
 * Les données viennent des statistiques de Minecraft (fichiers world/stats/&lt;uuid&gt;.json,
 * ou directement en mémoire pour les joueurs connectés).
 */
public final class StatsHttpServer {
    private static final Pattern PATH = Pattern.compile("^/stats/([0-9a-fA-F-]{32,36})/?$");
    private static final Gson GSON = new GsonBuilder().disableHtmlEscaping().create();

    private final ServerSettings settings;
    private HttpServer http;
    private ExecutorService executor;

    public StatsHttpServer(ServerSettings settings) {
        this.settings = settings;
    }

    public void start(MinecraftServer server) {
        try {
            http = HttpServer.create(new InetSocketAddress(settings.statsBind(), settings.statsPort()), 16);
        } catch (IOException e) {
            BuildevMod.LOGGER.error("Impossible d'ouvrir le port {} pour les statistiques", settings.statsPort(), e);
            return;
        }
        executor = Executors.newFixedThreadPool(2, r -> {
            Thread t = new Thread(r, "Buildev-Stats");
            t.setDaemon(true);
            return t;
        });
        http.setExecutor(executor);
        http.createContext("/stats/", exchange -> handle(server, exchange));
        http.start();
        BuildevMod.LOGGER.info("Statistiques des joueurs disponibles sur http://{}:{}/stats/<uuid>", settings.statsBind(), settings.statsPort());
    }

    public void stop() {
        if (http != null) http.stop(0);
        if (executor != null) executor.shutdownNow();
    }

    private void handle(MinecraftServer server, HttpExchange exchange) throws IOException {
        try (exchange) {
            exchange.getResponseHeaders().set("Access-Control-Allow-Origin", "*");
            if (!"GET".equals(exchange.getRequestMethod())) {
                send(exchange, 405, Map.of("error", "Méthode non autorisée"));
                return;
            }
            Matcher m = PATH.matcher(exchange.getRequestURI().getPath());
            UUID uuid = m.matches() ? parseUuid(m.group(1)) : null;
            if (uuid == null) {
                send(exchange, 400, Map.of("error", "UUID invalide"));
                return;
            }
            Map<String, Object> stats;
            try {
                // Les données du jeu se lisent sur le fil principal du serveur.
                stats = server.submit(() -> {
                    try {
                        return collect(server, uuid);
                    } catch (IOException e) {
                        throw new UncheckedIOException(e);
                    }
                }).get(5, TimeUnit.SECONDS);
            } catch (Exception e) {
                BuildevMod.LOGGER.warn("Statistiques indisponibles pour {}", uuid, e);
                send(exchange, 503, Map.of("error", "Serveur occupé, réessaie plus tard"));
                return;
            }
            if (stats == null) send(exchange, 404, Map.of("error", "Ce joueur ne s'est jamais connecté"));
            else send(exchange, 200, stats);
        }
    }

    private static UUID parseUuid(String raw) {
        String hex = raw.replace("-", "");
        if (hex.length() != 32) return null;
        try {
            return UUID.fromString(hex.replaceFirst("(.{8})(.{4})(.{4})(.{4})(.{12})", "$1-$2-$3-$4-$5"));
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    private static void send(HttpExchange exchange, int status, Object body) throws IOException {
        byte[] bytes = GSON.toJson(body).getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "application/json; charset=utf-8");
        exchange.sendResponseHeaders(status, bytes.length);
        try (OutputStream out = exchange.getResponseBody()) {
            out.write(bytes);
        }
    }

    /** Statistiques d'un joueur, ou null s'il ne s'est jamais connecté. Appelé sur le fil du serveur. */
    private static Map<String, Object> collect(MinecraftServer server, UUID uuid) throws IOException {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("uuid", uuid.toString());
        ServerPlayer player = server.getPlayerList().getPlayer(uuid);
        Path file = server.getWorldPath(LevelResource.PLAYER_STATS_DIR).resolve(uuid + ".json");

        if (player != null) {
            ServerStatsCounter counter = player.getStats();
            long mined = 0;
            for (Block block : BuiltInRegistries.BLOCK) mined += counter.getValue(Stats.BLOCK_MINED.get(block));
            out.put("online", true);
            out.put("lastSeen", Instant.now().toString());
            out.put("playTimeTicks", counter.getValue(Stats.CUSTOM.get(Stats.PLAY_TIME)));
            out.put("deaths", counter.getValue(Stats.CUSTOM.get(Stats.DEATHS)));
            out.put("mobKills", counter.getValue(Stats.CUSTOM.get(Stats.MOB_KILLS)));
            out.put("playerKills", counter.getValue(Stats.CUSTOM.get(Stats.PLAYER_KILLS)));
            out.put("blocksMined", mined);
            out.put("distanceWalkedCm", counter.getValue(Stats.CUSTOM.get(Stats.WALK_ONE_CM)));
            out.put("jumps", counter.getValue(Stats.CUSTOM.get(Stats.JUMP)));
            return out;
        }

        if (!Files.isRegularFile(file)) return null;
        JsonObject root = JsonParser.parseString(Files.readString(file, StandardCharsets.UTF_8)).getAsJsonObject();
        JsonObject all = root.has("stats") ? root.getAsJsonObject("stats") : new JsonObject();
        JsonObject custom = all.has("minecraft:custom") ? all.getAsJsonObject("minecraft:custom") : new JsonObject();
        long mined = 0;
        if (all.has("minecraft:mined")) {
            for (Map.Entry<String, JsonElement> e : all.getAsJsonObject("minecraft:mined").entrySet()) mined += e.getValue().getAsLong();
        }
        out.put("online", false);
        out.put("lastSeen", Files.getLastModifiedTime(file).toInstant().toString());
        out.put("playTimeTicks", value(custom, Stats.PLAY_TIME));
        out.put("deaths", value(custom, Stats.DEATHS));
        out.put("mobKills", value(custom, Stats.MOB_KILLS));
        out.put("playerKills", value(custom, Stats.PLAYER_KILLS));
        out.put("blocksMined", mined);
        out.put("distanceWalkedCm", value(custom, Stats.WALK_ONE_CM));
        out.put("jumps", value(custom, Stats.JUMP));
        return out;
    }

    private static long value(JsonObject custom, Identifier id) {
        JsonElement e = custom.get(id.toString());
        return e == null ? 0 : e.getAsLong();
    }
}
