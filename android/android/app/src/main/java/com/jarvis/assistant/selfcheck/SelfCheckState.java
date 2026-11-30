package com.jarvis.assistant.selfcheck;

import android.content.Context;
import android.content.SharedPreferences;

/** Schalter, letzte echte Prüfzeit und der zuletzt gemeldete Fehler. Kein Netz. */
public final class SelfCheckState {
    private SelfCheckState() {}

    private static final String PREFS = "jarvis_selfcheck";
    private static final String ENABLED = "enabled";
    private static final String CHECKED = "lastCheckAt";
    private static final String NOTIFIED = "notified";
    private static final String ERR_OPEN = "lastErrorOpen";
    private static final String ERR_TEXT = "lastErrorText";
    private static final String ERR_CODE = "lastErrorCode";

    private static SharedPreferences prefs(Context c) {
        return c.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** Fehlender Schalter: an. Der Nutzer schaltet in den Einstellungen ab. */
    public static boolean enabled(Context c) {
        return prefs(c).getBoolean(ENABLED, true);
    }

    public static void setEnabled(Context c, boolean on) {
        prefs(c).edit().putBoolean(ENABLED, on).apply();
    }

    public static String lastCheckAt(Context c) {
        return prefs(c).getString(CHECKED, "");
    }

    public static String notified(Context c) {
        return prefs(c).getString(NOTIFIED, "");
    }

    public static boolean lastErrorOpen(Context c) {
        return prefs(c).getBoolean(ERR_OPEN, false);
    }

    public static String lastErrorText(Context c) {
        return prefs(c).getString(ERR_TEXT, "");
    }

    public static String lastErrorCode(Context c) {
        return prefs(c).getString(ERR_CODE, "");
    }

    public static void saveRun(Context c, String checkedAt, boolean ok, String signature, boolean notifiedNow,
                                String errorCode, String errorText) {
        SharedPreferences.Editor ed = prefs(c).edit();
        ed.putString(CHECKED, checkedAt == null ? "" : checkedAt);
        if (ok) {
            ed.putString(NOTIFIED, "");
            ed.putBoolean(ERR_OPEN, false);
            ed.putString(ERR_TEXT, "");
            ed.putString(ERR_CODE, "");
        } else {
            ed.putBoolean(ERR_OPEN, true);
            ed.putString(ERR_TEXT, errorText == null ? "" : errorText);
            ed.putString(ERR_CODE, errorCode == null ? "" : errorCode);
            ed.putString(NOTIFIED, notifiedNow ? signature : notified(c).isEmpty() ? signature : notified(c));
        }
        ed.apply();
    }
}
