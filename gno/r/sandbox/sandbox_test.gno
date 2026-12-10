package sandbox

import "testing"

func TestPushDirection(t *testing.T) {
	const plenty0, plenty1 = 10_000_000, 40_000_000 // 10 GNOT, 40 GNS
	cases := []struct {
		name               string
		from, lower, upper int32
		have0, have1       int64
		wantSell0          bool
	}{
		// Position 24 on Dec 10: tick 13912 in 13800 to 14200. The lower edge
		// is 132 ticks away and the upper one 308, so sell GNOT.
		{"nearer edge is below", 13912, 13800, 14200, plenty0, plenty1, true},
		{"nearer edge is above", 14150, 13800, 14200, plenty0, plenty1, false},
		{"a tie goes down", 14000, 13800, 14200, plenty0, plenty1, true},
		// Short of GNOT: go up instead, since that way is deep and funded.
		{"short of GNOT", 13912, 13800, 14200, 1_000_000, plenty1, false},
		// Short of both: keep the nearer edge and let the push fail clearly.
		{"short of both", 13912, 13800, 14200, 1_000_000, 1_000_000, true},
		// Below would leave deep liquidity, so go up even though it is further.
		{"below is too shallow", 13050, 13000, 13400, plenty0, plenty1, false},
		{"above is too shallow", 14950, 14600, 15000, plenty0, plenty1, true},
	}
	for _, c := range cases {
		if got := pushDirection(c.from, c.lower, c.upper, c.have0, c.have1); got != c.wantSell0 {
			t.Errorf("%s: sell GNOT = %v, want %v", c.name, got, c.wantSell0)
		}
	}
}
