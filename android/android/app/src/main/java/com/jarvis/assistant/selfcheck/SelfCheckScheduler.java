package com.jarvis.assistant.selfcheck;

import android.content.Context;

import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;

import java.util.concurrent.TimeUnit;

/**
 * Ein periodischer Auftrag, eindeutiger Name {@link SelfCheckRules#WORK}.
 * Mindestens 15 Minuten (WorkManager-Untergrenze). Kein Vordergrunddienst, kein Netz.
 * KEEP beim Start, UPDATE wenn der Schalter sich ändert, sonst abbrechen.
 * Samsung kann den Lauf verschieben – die App speichert nur die echte Uhrzeit.
 */
public final class SelfCheckScheduler {
    private SelfCheckScheduler() {}

    public static void ensure(Context c) {
        if (SelfCheckState.enabled(c)) schedule(c, ExistingPeriodicWorkPolicy.KEEP);
        else cancel(c);
    }

    public static void apply(Context c, boolean enabled) {
        SelfCheckState.setEnabled(c, enabled);
        if (enabled) schedule(c, ExistingPeriodicWorkPolicy.UPDATE);
        else cancel(c);
    }

    private static void schedule(Context c, ExistingPeriodicWorkPolicy policy) {
        int minutes = SelfCheckRules.normalizeInterval(SelfCheckRules.INTERVAL_MIN);
        PeriodicWorkRequest req = new PeriodicWorkRequest.Builder(SelfCheckWorker.class, minutes, TimeUnit.MINUTES)
            .setConstraints(new Constraints.Builder().build())
            .build();
        WorkManager.getInstance(c).enqueueUniquePeriodicWork(SelfCheckRules.WORK, policy, req);
    }

    public static void cancel(Context c) {
        WorkManager.getInstance(c).cancelUniqueWork(SelfCheckRules.WORK);
        SelfCheckNotifier.clear(c);
    }
}
