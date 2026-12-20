package nl.moeilijkwoord;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.List;
import java.util.Random;

/**
 * Bewaarde woorden en het gekozen "andere woord", gedeeld door widget en app.
 * De bewaarde woorden hebben dezelfde vorm als in de webversie: [{w, d, at}].
 */
final class Opslag {
    private static final String NAAM = "moeilijk-woord", BEWAARD = "bewaard", KEUZE = "keuze", KEUZE_DAG = "keuzeDag";

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(NAAM, Context.MODE_PRIVATE);
    }

    static String bewaardJson(Context ctx) {
        return prefs(ctx).getString(BEWAARD, "[]");
    }

    static void zetBewaardJson(Context ctx, String json) {
        try {
            new JSONArray(json);
        } catch (Exception e) {
            return;
        }
        prefs(ctx).edit().putString(BEWAARD, json).apply();
    }

    static boolean isBewaard(Context ctx, String woord) {
        try {
            JSONArray a = new JSONArray(bewaardJson(ctx));
            for (int i = 0; i < a.length(); i++) if (woord.equals(a.getJSONObject(i).optString("w"))) return true;
        } catch (Exception ignored) {
        }
        return false;
    }

    static int aantalBewaard(Context ctx) {
        try {
            return new JSONArray(bewaardJson(ctx)).length();
        } catch (Exception e) {
            return 0;
        }
    }

    static void wisselBewaard(Context ctx, Woorden.Woord w) {
        try {
            JSONArray oud = new JSONArray(bewaardJson(ctx)), nieuw = new JSONArray();
            boolean had = false;
            for (int i = 0; i < oud.length(); i++) {
                JSONObject o = oud.getJSONObject(i);
                if (w.woord.equals(o.optString("w"))) had = true;
                else nieuw.put(o);
            }
            if (!had) nieuw.put(new JSONObject().put("w", w.woord).put("d", w.betekenis).put("at", System.currentTimeMillis()));
            prefs(ctx).edit().putString(BEWAARD, nieuw.toString()).apply();
        } catch (Exception ignored) {
        }
    }

    /** Het woord dat nu getoond wordt: een gekozen ander woord van vandaag, anders het woord van de dag. */
    static int huidig(Context ctx) {
        List<Woorden.Woord> lijst = Woorden.alle(ctx);
        long dag = Woorden.vandaag();
        SharedPreferences p = prefs(ctx);
        int keuze = p.getInt(KEUZE, -1);
        if (p.getLong(KEUZE_DAG, -1) == dag && keuze >= 0 && keuze < lijst.size()) return keuze;
        return Woorden.dagIndex(dag, lijst.size());
    }

    static boolean isExtra(Context ctx) {
        return huidig(ctx) != Woorden.dagIndex(Woorden.vandaag(), Woorden.alle(ctx).size());
    }

    static void anderWoord(Context ctx) {
        int n = Woorden.alle(ctx).size(), nu = huidig(ctx);
        if (n < 2) return;
        int i = new Random().nextInt(n - 1);
        if (i >= nu) i++;
        prefs(ctx).edit().putInt(KEUZE, i).putLong(KEUZE_DAG, Woorden.vandaag()).apply();
    }
}
