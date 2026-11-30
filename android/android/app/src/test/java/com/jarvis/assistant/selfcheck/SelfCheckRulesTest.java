package com.jarvis.assistant.selfcheck;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import org.junit.Test;

public class SelfCheckRulesTest {
    private static final long NOW = 1_700_000_000_000L;

    @Test
    public void keinProblemOhneFehlalarm() {
        SelfCheckRules.Outcome ok = SelfCheckRules.evaluate(true, true, Collections.emptyList(), false, null, false, "", "", NOW);
        assertTrue(ok.ok);
        assertFalse(ok.notify);
        assertFalse(ok.onTime);
        SelfCheckRules.Outcome unknownAlarms = SelfCheckRules.evaluate(true, true,
            Collections.singletonList(new SelfCheckRules.Reminder("9", NOW + 60_000, false)),
            false, null, false, "", "", NOW);
        assertTrue(unknownAlarms.ok);
        assertFalse(unknownAlarms.notify);
    }

    @Test
    public void speicherErinnerungUndLetzterFehler() {
        SelfCheckRules.Outcome storage = SelfCheckRules.evaluate(false, true, Collections.emptyList(), false, null, false, "", "", NOW);
        assertFalse(storage.ok);
        assertTrue(storage.notify);
        assertEquals("storage", storage.problems.get(0).code);
        SelfCheckRules.Outcome again = SelfCheckRules.evaluate(false, true, Collections.emptyList(), false, null, false, "", "storage", NOW);
        assertFalse(again.ok);
        assertFalse(again.notify);

        SelfCheckRules.Outcome missing = SelfCheckRules.evaluate(true, true,
            Arrays.asList(new SelfCheckRules.Reminder("1", NOW + 60_000, false), new SelfCheckRules.Reminder("2", NOW - 60_000, false)),
            true, new HashSet<>(), false, "", "", NOW);
        assertFalse(missing.ok);
        assertEquals("reminders-missing", missing.problems.get(0).code);

        SelfCheckRules.Outcome err = SelfCheckRules.evaluate(true, true, Collections.emptyList(), false, null, true, "Die Erinnerung ließ sich nicht planen.", "", NOW);
        assertFalse(err.ok);
        assertTrue(err.notify);
        assertEquals("last-error", err.problems.get(0).code);
        assertFalse(SelfCheckRules.evaluate(true, true, Collections.emptyList(), false, null, false, "alt", "", NOW).notify);
    }

    @Test
    public void intervallNieUnter15UndEinName() {
        assertEquals(15, SelfCheckRules.normalizeInterval(0));
        assertEquals(15, SelfCheckRules.normalizeInterval(5));
        assertEquals(15, SelfCheckRules.INTERVAL_MIN);
        assertTrue(SelfCheckRules.INTERVAL_MIN >= 15);
        assertEquals("jarvis-self-check", SelfCheckRules.WORK);
    }
}
