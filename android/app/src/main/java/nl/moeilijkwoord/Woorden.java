package nl.moeilijkwoord;

import android.content.Context;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

/** Leest de woordenlijst uit woorden.js (dezelfde lijst als de webversie). */
final class Woorden {

    static final class Woord {
        final String woord, afbreking, soort, betekenis, voorbeeld, herkomst;

        Woord(JSONObject o) {
            woord = o.optString("w");
            afbreking = o.optString("a");
            soort = o.optString("s");
            betekenis = o.optString("d");
            voorbeeld = o.optString("v");
            herkomst = o.optString("h");
        }
    }

    private static List<Woord> lijst;

    static synchronized List<Woord> alle(Context ctx) {
        if (lijst != null) return lijst;
        List<Woord> uit = new ArrayList<>();
        try (InputStream in = ctx.getAssets().open("woorden.js")) {
            ByteArrayOutputStream buf = new ByteArrayOutputStream();
            byte[] b = new byte[8192];
            int n;
            while ((n = in.read(b)) > 0) buf.write(b, 0, n);
            String js = buf.toString(StandardCharsets.UTF_8.name());
            JSONArray arr = new JSONArray(naarJson(js.substring(js.indexOf('[', js.indexOf("WOORDEN")), js.lastIndexOf(']') + 1)));
            for (int i = 0; i < arr.length(); i++) uit.add(new Woord(arr.getJSONObject(i)));
        } catch (Exception e) {
            throw new IllegalStateException("woorden.js kon niet gelezen worden", e);
        }
        lijst = uit;
        return lijst;
    }

    /** Zet een JavaScript-lijst met objecten om naar JSON: sleutels tussen aanhalingstekens, geen commentaar of komma's aan het eind. */
    static String naarJson(String js) {
        StringBuilder out = new StringBuilder(js.length() + 512);
        int i = 0, len = js.length();
        while (i < len) {
            char c = js.charAt(i);
            if (c == '"' || c == '\'') {
                char q = c;
                out.append('"');
                i++;
                while (i < len && js.charAt(i) != q) {
                    char d = js.charAt(i);
                    if (d == '\\' && i + 1 < len) { out.append(d).append(js.charAt(i + 1)); i += 2; continue; }
                    if (d == '"' && q == '\'') out.append('\\');
                    out.append(d);
                    i++;
                }
                out.append('"');
                i++;
            } else if (c == '/' && i + 1 < len && js.charAt(i + 1) == '/') {
                while (i < len && js.charAt(i) != '\n') i++;
            } else if (Character.isLetter(c) || c == '_') {
                int s = i;
                while (i < len && (Character.isLetterOrDigit(js.charAt(i)) || js.charAt(i) == '_')) i++;
                out.append('"').append(js, s, i).append('"');
            } else if (c == ']' || c == '}') {
                int k = out.length() - 1;
                while (k >= 0 && Character.isWhitespace(out.charAt(k))) k--;
                if (k >= 0 && out.charAt(k) == ',') out.setLength(k);
                out.append(c);
                i++;
            } else {
                out.append(c);
                i++;
            }
        }
        return out.toString();
    }

    /** Dagnummer van de lokale datum; zelfde formule als de webversie, dus hetzelfde woord van de dag. */
    static long vandaag() {
        return LocalDate.now().toEpochDay();
    }

    static int dagIndex(long dag, int n) {
        int stap = 37;
        while (ggd(stap, n) != 1) stap++;
        return (int) (((dag * stap) % n + n) % n);
    }

    private static int ggd(int a, int b) {
        return b == 0 ? a : ggd(b, a % b);
    }
}
