package rangekeeper

import (
	"strings"
	"testing"
)

func mustPanic(t *testing.T, name string, f func()) {
	t.Helper()
	defer func() {
		if recover() == nil {
			t.Errorf("%s: expected a panic", name)
		}
	}()
	f()
}

func TestRulesLimits(t *testing.T) {
	r := newRules(500, 30, 100, 5, true)
	if r.SpreadBps != 500 || r.WaitMinutes != 30 || r.SlippageBps != 100 || r.TipBps != 5 || !r.Restake || r.Paused {
		t.Errorf("newRules kept the wrong values: %+v", r)
	}
	newRules(MinSpreadBps, MinWaitMinutes, MinSlippageBps, 0, false)
	newRules(MaxSpreadBps, MaxWaitMinutes, MaxSlippageBps, MaxTipBps, false)

	mustPanic(t, "spread too narrow", func() { newRules(MinSpreadBps-1, 30, 100, 5, false) })
	mustPanic(t, "spread too wide", func() { newRules(MaxSpreadBps+1, 30, 100, 5, false) })
	mustPanic(t, "no wait", func() { newRules(500, 0, 100, 5, false) })
	mustPanic(t, "wait over a day", func() { newRules(500, MaxWaitMinutes+1, 100, 5, false) })
	mustPanic(t, "slippage too tight", func() { newRules(500, 30, MinSlippageBps-1, 5, false) })
	mustPanic(t, "slippage too loose", func() { newRules(500, 30, MaxSlippageBps+1, 5, false) })
	mustPanic(t, "tip too big", func() { newRules(500, 30, 100, MaxTipBps+1, false) })
}

func TestWords(t *testing.T) {
	cases := []struct{ got, want string }{
		// Width is 2×spread rounded to whole spacings, at least one.
		{widthWords(500, 60), "10.7%"},  // 17 steps, 1020 ticks: 1.0001^1020 = 1.1074
		{widthWords(100, 200), "2.0%"},  // the judge's case: one step, 200 ticks
		{widthWords(300, 200), "6.1%"},  // 3 steps, 600 ticks: 1.0618
		{widthWords(10, 60), "0.6%"},    // narrower than a step still gets one
		{widthWords(500, 0), "?"},
		{fmtAmount(wugnotKey, 40), "under 0.0001 GNOT"}, // dust never reads "0"
		{fmtAmount(wugnotKey, 1_500_000), "1.5 GNOT"},
		{bpsPct(150), "1.5"},
		{bpsPct(5), "0.05"},
		{bpsPct(100), "1"},
		{plural(1, "move", "moves"), "1 move"},
		{plural(0, "move", "moves"), "0 moves"},
		{feeWords(3000), "0.3%"},
		{feeWords(10000), "1%"},
		{duration(45), "45 s"},
		{duration(3 * 60), "3 min"},
		{duration(125 * 60), "2 h 5 min"},
		{trimDecimals("4.05490000", 4), "4.0549"},
		{trimDecimals("3.93700000", 4), "3.937"},
		{shortAddr(address("g1udq0zq8ewha2a47tz4ygqakkdcxxx027p0dqeg")), "g1udq0z...dqeg"},
	}
	for i, c := range cases {
		if c.got != c.want {
			t.Errorf("case %d: got %q, want %q", i, c.got, c.want)
		}
	}
}

func TestMoveStory(t *testing.T) {
	g := &Guard{
		ID: 21, Token0: "gno.land/r/gnoland/wugnot.wugnot", Token1: "gno.land/r/gnoswap/gns.GNS",
		Fee: 3000, Spacing: 60, Rules: Rules{WaitMinutes: 1},
	}
	// The staked move made on Onyx at block 1748477.
	m := &Move{
		Keeper: address("g1udq0zq8ewha2a47tz4ygqakkdcxxx027p0dqeg"), Side: -1,
		Spot: 13845, Average: 13845, OldLower: 13860, OldUpper: 13920, NewLower: 13800, NewUpper: 13860,
		Out0: 1_111_600, Fee0: 300, Tip0: 1_100,
		Sell0: true, Sold: 801_100, Bought: 3_183_800, Floor: 3_152_300,
		In0: 309_700, In1: 3_183_400, Back1: 400,
		Unstaked: true, Restaked: true,
	}
	s := moveStory(g, m)
	for _, want := range []string{
		"The price went **below** the range",
		"Unstaked it from GnoSwap's staker (no rewards were due).",
		"Keeper `g1udq0z...dqeg` earned 0.0011 GNOT.",
		"Sold 0.8011 GNOT for 3.1838 GNS (at least 3.1523 GNS was required).",
		"Sent 0.0004 GNS that did not fit back to the owner.",
		"Staked it again.",
	} {
		if !strings.Contains(s, want) {
			t.Errorf("story is missing %q:\n%s", want, s)
		}
	}

	// A move by the owner pays no tip and says who moved it.
	m.Tip0, m.Unstaked, m.Restaked = 0, false, false
	s = moveStory(g, m)
	if !strings.Contains(s, "Moved by `g1udq0z...dqeg`.") || strings.Contains(s, "staker") {
		t.Errorf("owner move reads wrong:\n%s", s)
	}
}
