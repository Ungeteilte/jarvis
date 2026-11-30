package com.jarvis.assistant.selfcheck;

import android.Manifest;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;

import androidx.core.content.ContextCompat;
import androidx.security.crypto.EncryptedSharedPreferences;
import androidx.security.crypto.MasterKeys;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/**
 * Liest den bestehenden sicheren Speicher (derselbe wie die App) und prüft lokal.
 * Lässt sich der Tresor vor dem Entsperren nicht öffnen, gibt es keine Meldung.
 */
public final class SelfCheckRunner {
    private SelfCheckRunner() {}

    static boolean canNotify(Context c) {
        if (Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(c, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            return false;
        }
        return androidx.core.app.NotificationManagerCompat.from(c).areNotificationsEnabled();
    }

    public static void run(Context c) {
        SharedPreferences secure;
        try {
            String masterKey = MasterKeys.getOrCreate(MasterKeys.AES256_GCM_SPEC);
            secure = EncryptedSharedPreferences.create(
                "jarvis_secure",
                masterKey,
                c.getApplicationContext(),
                EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
            );
        } catch (Exception e) {
            return;
        }
        boolean storageOk = probe(secure);
        List<SelfCheckRules.Reminder> reminders = new ArrayList<>();
        boolean readable = readReminders(secure, reminders);
        long now = System.currentTimeMillis();
        // Die Alarmliste des Systems lesen wir hier nicht: ein leerer Blick wäre ein Fehlalarm.
        SelfCheckRules.Outcome out = SelfCheckRules.evaluate(
            storageOk, readable, reminders, false, null, false, "", SelfCheckState.notified(c), now);
        String when = new java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ssXXX", java.util.Locale.GERMANY)
            .format(new java.util.Date(now));
        String text = "";
        String code = "";
        if (!out.ok && !out.problems.isEmpty()) {
            StringBuilder b = new StringBuilder();
            for (SelfCheckRules.Problem p : out.problems) {
                if (b.length() > 0) b.append(' ');
                b.append(p.text);
            }
            text = b.toString();
            code = out.problems.get(0).code;
        }
        SelfCheckState.saveRun(c, when, out.ok, out.signature, out.notify, code, text);
        if (out.ok) SelfCheckNotifier.clear(c);
        else if (out.notify) SelfCheckNotifier.show(c, text);
    }

    private static boolean probe(SharedPreferences secure) {
        String key = "jarvis.selfcheckProbe";
        String token = "p" + System.currentTimeMillis();
        try {
            secure.edit().putString(key, token).commit();
            boolean ok = token.equals(secure.getString(key, ""));
            secure.edit().remove(key).commit();
            return ok;
        } catch (Exception e) {
            return false;
        }
    }

    /** Fehlender Schlüssel = keine Erinnerungen. Kaputter Text = nicht lesbar. */
    static boolean readReminders(SharedPreferences secure, List<SelfCheckRules.Reminder> out) {
        if (!secure.contains("jarvis.reminders")) return true;
        String raw = secure.getString("jarvis.reminders", "");
        if (raw == null || raw.isEmpty()) return true;
        try {
            JSONArray arr = new JSONArray(raw);
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.optJSONObject(i);
                if (o == null) return false;
                String id = o.has("id") ? String.valueOf(o.get("id")) : "";
                String at = o.optString("at", "");
                String text = o.optString("text", "");
                if (id.isEmpty() || at.isEmpty() || text.isEmpty()) return false;
                long ms = parseIso(at);
                if (ms < 0) return false;
                out.add(new SelfCheckRules.Reminder(id, ms, o.optBoolean("done", false)));
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    /** ISO-Zeit aus der App (…Z oder mit Offset). API 23, ohne java.time. -1 = unleserlich. */
    static long parseIso(String at) {
        try {
            if (at == null) return -1;
            String s = at.trim();
            boolean zulu = s.endsWith("Z");
            if (zulu) s = s.substring(0, s.length() - 1);
            String zone = "";
            int signAt = Math.max(s.lastIndexOf('+'), s.lastIndexOf('-'));
            if (!zulu && signAt > 10) {
                zone = s.substring(signAt);
                s = s.substring(0, signAt);
            }
            int dot = s.indexOf('.');
            if (dot > 0) s = s.substring(0, dot);
            java.text.SimpleDateFormat fmt = new java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", java.util.Locale.US);
            fmt.setTimeZone(java.util.TimeZone.getTimeZone("UTC"));
            long ms = fmt.parse(s).getTime();
            if (!zulu && zone.length() >= 3) {
                String zz = zone.replace(":", "");
                int sign = zz.startsWith("-") ? -1 : 1;
                int hh = Integer.parseInt(zz.substring(1, 3));
                int mm = zz.length() >= 5 ? Integer.parseInt(zz.substring(3, 5)) : 0;
                ms -= sign * (hh * 3600000L + mm * 60000L);
            }
            return ms;
        } catch (Exception e) {
            return -1;
        }
    }
}
