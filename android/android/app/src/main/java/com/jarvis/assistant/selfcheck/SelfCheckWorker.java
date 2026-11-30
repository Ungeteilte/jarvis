package com.jarvis.assistant.selfcheck;

import android.content.Context;

import androidx.annotation.NonNull;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

/** Kurze lokale Prüfung. Kein Vordergrunddienst, kein Netz, keine KI. */
public class SelfCheckWorker extends Worker {
    public SelfCheckWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    @NonNull
    @Override
    public Result doWork() {
        Context c = getApplicationContext();
        if (!SelfCheckState.enabled(c)) return Result.success();
        try {
            SelfCheckRunner.run(c);
        } catch (Exception ignored) {
            // Ein Absturz der Prüfung ist kein Beleg für einen Fehler am Gerät – keine Meldung.
        }
        return Result.success();
    }
}
