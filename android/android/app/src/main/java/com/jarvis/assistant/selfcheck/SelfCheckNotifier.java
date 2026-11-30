package com.jarvis.assistant.selfcheck;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

import com.jarvis.assistant.MainActivity;
import com.jarvis.assistant.R;

/** Leiser Kanal. Nur bei einem echten Problem, sonst wird die Meldung entfernt. */
public final class SelfCheckNotifier {
    private SelfCheckNotifier() {}

    public static final String CHANNEL = "selfcheck_v1";
    public static final int ID = 4724;

    static void ensureChannel(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm == null || nm.getNotificationChannel(CHANNEL) != null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Kurze Prüfung", NotificationManager.IMPORTANCE_LOW);
        ch.setDescription("Leiser Hinweis, wenn die Prüfung auf dem Gerät ein echtes Problem findet");
        ch.setSound(null, null);
        ch.enableVibration(false);
        ch.enableLights(false);
        ch.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
        nm.createNotificationChannel(ch);
    }

    public static void show(Context c, String text) {
        if (!SelfCheckRunner.canNotify(c)) return;
        ensureChannel(c);
        Intent open = new Intent(c, MainActivity.class)
            .setAction(Intent.ACTION_MAIN)
            .addCategory(Intent.CATEGORY_LAUNCHER)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(c, 26, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_jarvis)
            .setContentTitle("Jarvis hat etwas bemerkt")
            .setContentText(text)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(text))
            .setContentIntent(pi)
            .setSilent(true)
            .setOnlyAlertOnce(true)
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setCategory(NotificationCompat.CATEGORY_STATUS);
        try {
            NotificationManagerCompat.from(c).notify(ID, b.build());
        } catch (SecurityException ignored) { /* Berechtigung fehlt – keine Meldung erzwingen */ }
    }

    public static void clear(Context c) {
        try { NotificationManagerCompat.from(c).cancel(ID); } catch (Exception ignored) {}
    }
}
