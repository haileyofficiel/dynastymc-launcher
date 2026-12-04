package fr.buildevstudios.mod.kingdoms.server;

import fr.buildevstudios.mod.BuildevMod;
import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.jspecify.annotations.Nullable;

/**
 * Petits outils de réflexion pour parler à Bukkit et à Towny sans en dépendre à la compilation :
 * le mod fonctionne aussi sur un serveur sans plugin, et résiste aux petits changements d'API de Towny.
 */
final class Reflect {
    private Reflect() {}

    private static final Map<String, Method> CACHE = new ConcurrentHashMap<>();

    /** Cherche une classe avec plusieurs chargeurs (mod, contexte, système, ou celui fourni). */
    static @Nullable Class<?> findClass(String name, ClassLoader... extra) {
        List<ClassLoader> loaders = new ArrayList<>(List.of(extra));
        loaders.add(Reflect.class.getClassLoader());
        loaders.add(Thread.currentThread().getContextClassLoader());
        loaders.add(ClassLoader.getSystemClassLoader());
        for (ClassLoader loader : loaders) {
            if (loader == null) continue;
            try {
                return Class.forName(name, true, loader);
            } catch (ClassNotFoundException | LinkageError ignored) {
                // On essaie le chargeur suivant.
            }
        }
        return null;
    }

    /** Méthode publique dont le nom et les types de paramètres correspondent aux arguments. */
    private static @Nullable Method find(Class<?> type, String name, Object[] args) {
        StringBuilder key = new StringBuilder(type.getName()).append('#').append(name);
        for (Object a : args) key.append('/').append(a == null ? "null" : a.getClass().getName());
        Method cached = CACHE.get(key.toString());
        if (cached != null) return cached;
        outer:
        for (Method m : type.getMethods()) {
            if (!m.getName().equals(name) || m.getParameterCount() != args.length) continue;
            Class<?>[] params = m.getParameterTypes();
            for (int i = 0; i < params.length; i++) {
                if (args[i] != null && !params[i].isInstance(args[i])) continue outer;
            }
            CACHE.put(key.toString(), m);
            return m;
        }
        return null;
    }

    /** Appelle la première méthode qui existe parmi les noms donnés (« getNationOrNull », « getNation »…). */
    static @Nullable Object call(@Nullable Object target, String names, Object... args) {
        if (target == null) return null;
        Class<?> type = target instanceof Class<?> c ? c : target.getClass();
        Object receiver = target instanceof Class<?> ? null : target;
        for (String name : names.split("\\|")) {
            Method m = find(type, name, args);
            if (m == null) continue;
            try {
                return m.invoke(receiver, args);
            } catch (ReflectiveOperationException | RuntimeException e) {
                // Méthode présente mais en erreur (ex. pas d'économie, pas de spawn) : on tente l'alternative.
                BuildevMod.LOGGER.debug("Appel {}.{} impossible : {}", type.getSimpleName(), name, e.toString());
            }
        }
        return null;
    }

    static @Nullable String string(@Nullable Object target, String names) {
        Object v = call(target, names);
        return v == null ? null : v.toString();
    }

    static boolean bool(@Nullable Object target, String names) {
        return call(target, names) instanceof Boolean b && b;
    }

    static long number(@Nullable Object target, String names) {
        return call(target, names) instanceof Number n ? n.longValue() : 0L;
    }

    static @Nullable Double decimal(@Nullable Object target, String names) {
        return call(target, names) instanceof Number n ? n.doubleValue() : null;
    }

    static Collection<?> list(@Nullable Object target, String names) {
        return call(target, names) instanceof Collection<?> c ? c : List.of();
    }

    /** Noms des objets d'une liste (getName()), triés. */
    static List<String> names(Collection<?> items, int max) {
        List<String> out = new ArrayList<>();
        for (Object o : items) {
            String n = string(o, "getName");
            if (n != null) out.add(n);
        }
        out.sort(String.CASE_INSENSITIVE_ORDER);
        return out.size() > max ? out.subList(0, max) : out;
    }
}
