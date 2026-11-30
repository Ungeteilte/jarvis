package com.jarvis.assistant.selfcheck;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * v0.13 – reine Entscheidung der kurzen Prüfung (ohne Android, per JUnit testbar).
 * Dieselbe Regel wie js/core/selfcheck.js. Kein Netz, keine KI.
 * onTime bleibt falsch: Samsung darf den Auftrag verschieben, die App behauptet keine Pünktlichkeit.
 */
public final class SelfCheckRules {
    private SelfCheckRules() {}

    public static final String WORK = "jarvis-self-check";
    /** WorkManager-Minimum. Darunter plant die App nicht. */
    public static final int INTERVAL_MIN = 15;

    public static final class Problem {
        public final String code;
        public final String text;
        public Problem(String code, String text) { this.code = code; this.text = text; }
    }

    public static final class Reminder {
        public final String id;
        public final long atMs;
        public final boolean done;
        public Reminder(String id, long atMs, boolean done) {
            this.id = id; this.atMs = atMs; this.done = done;
        }
    }

    public static final class Outcome {
        public final boolean ok;
        public final boolean notify;
        public final String signature;
        public final List<Problem> problems;
        /** Immer falsch. Die echte Uhrzeit steht getrennt in lastCheckAt. */
        public final boolean onTime = false;

        Outcome(boolean ok, boolean notify, String signature, List<Problem> problems) {
            this.ok = ok; this.notify = notify; this.signature = signature; this.problems = problems;
        }
    }

    /**
     * @param scheduledKnown false = Alarmliste unbekannt, dann keine Meldung über fehlende Erinnerungen
     * @param lastErrorOpen nur mit Text ein echtes, noch offenes Problem
     */
    public static Outcome evaluate(boolean storageOk, boolean remindersReadable, List<Reminder> reminders,
                                   boolean scheduledKnown, Set<String> scheduledIds, boolean lastErrorOpen,
                                   String lastErrorText, String alreadyNotified, long nowMs) {
        List<Problem> problems = new ArrayList<>();
        if (!storageOk) {
            problems.add(new Problem("storage", "Der Speicher auf dem Gerät lässt sich nicht lesen und schreiben."));
        }
        if (!remindersReadable) {
            problems.add(new Problem("reminders", "Die geplanten Erinnerungen lassen sich nicht mehr lesen."));
        } else if (scheduledKnown) {
            Set<String> ids = scheduledIds == null ? new HashSet<>() : scheduledIds;
            int missing = 0;
            if (reminders != null) {
                for (Reminder r : reminders) {
                    if (r == null || r.done || r.atMs <= nowMs) continue;
                    if (r.id == null || !ids.contains(r.id)) missing++;
                }
            }
            if (missing == 1) problems.add(new Problem("reminders-missing", "Eine geplante Erinnerung ist nicht mehr vorhanden."));
            else if (missing > 1) problems.add(new Problem("reminders-missing", missing + " geplante Erinnerungen sind nicht mehr vorhanden."));
        }
        if (lastErrorOpen && lastErrorText != null && !lastErrorText.trim().isEmpty()) {
            problems.add(new Problem("last-error", lastErrorText.trim()));
        }
        StringBuilder sig = new StringBuilder();
        for (int i = 0; i < problems.size(); i++) {
            if (i > 0) sig.append('|');
            sig.append(problems.get(i).code);
        }
        String signature = sig.toString();
        boolean notify = !problems.isEmpty() && !signature.equals(alreadyNotified == null ? "" : alreadyNotified);
        return new Outcome(problems.isEmpty(), notify, signature, problems);
    }

    /** Unbekannte oder zu kleine Werte werden auf 15 Minuten angehoben. */
    public static int normalizeInterval(int minutes) {
        if (minutes < INTERVAL_MIN) return INTERVAL_MIN;
        return minutes;
    }
}
