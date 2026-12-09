package rangemath

import (
	"strings"
	"testing"

	"gno.land/p/gnoswap/gnsmath/v1"
	u256 "gno.land/p/gnoswap/uint256/v1"
)

func TestFloorCeil(t *testing.T) {
	cases := []struct{ tick, spacing, floor, ceil int32 }{
		{0, 60, 0, 0},
		{59, 60, 0, 60},
		{60, 60, 60, 60},
		{-1, 60, -60, 0},
		{-60, 60, -60, -60},
		{-61, 60, -120, -60},
		{14006, 200, 14000, 14200},
		{-887272, 200, -887400, -887200},
		{887272, 200, 887200, 887400},
		{7, 1, 7, 7},
	}
	for _, c := range cases {
		if got := Floor(c.tick, c.spacing); got != c.floor {
			t.Errorf("Floor(%d, %d) = %d, want %d", c.tick, c.spacing, got, c.floor)
		}
		if got := Ceil(c.tick, c.spacing); got != c.ceil {
			t.Errorf("Ceil(%d, %d) = %d, want %d", c.tick, c.spacing, got, c.ceil)
		}
	}
}

func TestSideOf(t *testing.T) {
	cases := []struct {
		tick, lower, upper int32
		want               Side
	}{
		{100, 0, 200, Inside},
		{0, 0, 200, Inside},     // lower tick is inside
		{200, 0, 200, Above},    // upper tick is outside, as in the pool
		{-1, 0, 200, Below},
		{14006, 14400, 14940, Below},
		{15000, 14400, 14940, Above},
	}
	for _, c := range cases {
		if got := SideOf(c.tick, c.lower, c.upper); got != c.want {
			t.Errorf("SideOf(%d, %d, %d) = %s, want %s", c.tick, c.lower, c.upper, got, c.want)
		}
	}
}

func TestCenteredKnown(t *testing.T) {
	lower, upper, err := Centered(14006, 1200, 200)
	if err != nil {
		t.Fatal(err)
	}
	if lower != 13400 || upper != 14600 {
		t.Errorf("Centered(14006, 1200, 200) = [%d, %d), want [13400, 14600)", lower, upper)
	}
	// A width under one spacing still gives one spacing.
	lower, upper, err = Centered(14006, 10, 200)
	if err != nil {
		t.Fatal(err)
	}
	if lower != 14000 || upper != 14200 {
		t.Errorf("Centered(14006, 10, 200) = [%d, %d), want [14000, 14200)", lower, upper)
	}
	if _, _, err := Centered(0, 100, 0); err != ErrBadSpacing {
		t.Errorf("zero spacing: got %v", err)
	}
	if _, _, err := Centered(0, 0, 60); err != ErrBadWidth {
		t.Errorf("zero width: got %v", err)
	}
	if _, _, err := Centered(MaxTick+1, 100, 60); err != ErrBadTick {
		t.Errorf("tick past max: got %v", err)
	}
}

func TestCenteredInvariants(t *testing.T) {
	ticks := []int32{0, 1, -1, 59, -59, 14006, -14006, 230270, -230270, 887000, -887000, 887272, -887272}
	widths := []int32{1, 60, 100, 1200, 5000, 2000000}
	spacings := []int32{1, 10, 60, 200}
	for _, tick := range ticks {
		for _, width := range widths {
			for _, spacing := range spacings {
				lower, upper, err := Centered(tick, width, spacing)
				if err != nil {
					t.Fatalf("Centered(%d, %d, %d): %v", tick, width, spacing, err)
				}
				minUsable, maxUsable := UsableBounds(spacing)
				if lower%spacing != 0 || upper%spacing != 0 {
					t.Errorf("Centered(%d, %d, %d) = [%d, %d): ends not on spacing", tick, width, spacing, lower, upper)
				}
				if lower >= upper {
					t.Errorf("Centered(%d, %d, %d) = [%d, %d): empty", tick, width, spacing, lower, upper)
				}
				if lower < minUsable || upper > maxUsable {
					t.Errorf("Centered(%d, %d, %d) = [%d, %d): outside usable ticks", tick, width, spacing, lower, upper)
				}
				if tick >= minUsable && tick < maxUsable && SideOf(tick, lower, upper) != Inside {
					t.Errorf("Centered(%d, %d, %d) = [%d, %d): does not contain the tick", tick, width, spacing, lower, upper)
				}
				// Away from the ends of the price scale, the range's middle
				// is at most half a spacing from the tick.
				if lower > minUsable && upper < maxUsable {
					mid := int64(lower) + int64(upper-lower)/2
					if off := TicksApart(int32(mid), tick); off > int64(spacing)/2+1 {
						t.Errorf("Centered(%d, %d, %d) = [%d, %d): middle %d is %d ticks off", tick, width, spacing, lower, upper, mid, off)
					}
				}
			}
		}
	}
}

func TestCenteredRoundsToNearest(t *testing.T) {
	// 13705 with a 400-tick range on spacing 200: [13600, 14000) has its
	// middle 95 ticks from the price; flooring would give [13400, 13800),
	// with the price 95 ticks from the top edge.
	lower, upper, _ := Centered(13705, 400, 200)
	if lower != 13600 || upper != 14000 {
		t.Errorf("Centered(13705, 400, 200) = [%d, %d), want [13600, 14000)", lower, upper)
	}
}

// leftoverBps simulates PlanSwap's swap at a fixed price (no price impact),
// adds as much liquidity as fits, and returns how much value is left over, in
// basis points of the total.
func leftoverBps(t *testing.T, tick, lower, upper int32, a0, a1 uint64, feePPM uint64) (SwapPlan, uint64) {
	t.Helper()
	s := gnsmath.TickMathGetSqrtRatioAtTick(tick)
	amount0 := u256.NewUint(a0)
	amount1 := u256.NewUint(a1)
	plan := PlanSwap(s, lower, upper, amount0, amount1, feePPM, nil)

	keep := u256.NewUint(FeeUnit - feePPM)
	fu := u256.NewUint(FeeUnit)
	if plan.ZeroForOne {
		out := u256.MulDiv(ValueInToken1(plan.AmountIn, s), keep, fu)
		amount0 = u256.Zero().Sub(amount0, plan.AmountIn)
		amount1 = u256.Zero().Add(amount1, out)
	} else {
		out := u256.MulDiv(u256.MulDiv(plan.AmountIn, q96(), PriceX96(s)), keep, fu)
		amount1 = u256.Zero().Sub(amount1, plan.AmountIn)
		amount0 = u256.Zero().Add(amount0, out)
	}

	sa := gnsmath.TickMathGetSqrtRatioAtTick(lower)
	sb := gnsmath.TickMathGetSqrtRatioAtTick(upper)
	liq := gnsmath.GetLiquidityForAmounts(s, sa, sb, amount0, amount1)
	used0, used1 := gnsmath.GetAmountsForLiquidity(s, sa, sb, liq)

	left0 := u256.Zero().Sub(amount0, used0)
	left1 := u256.Zero().Sub(amount1, used1)
	leftValue := u256.Zero().Add(ValueInToken1(left0, s), left1)
	totalValue := u256.Zero().Add(ValueInToken1(amount0, s), amount1)
	if totalValue.IsZero() {
		return plan, 0
	}
	return plan, u256.MulDiv(leftValue, u256.NewUint(BpsUnit), totalValue).Uint64()
}

func TestPlanSwapLeavesLittleBehind(t *testing.T) {
	cases := []struct {
		name               string
		tick, lower, upper int32
		a0, a1             uint64
		feePPM             uint64
		zeroForOne         bool
	}{
		{"all token0, centred", 14006, 13400, 14600, 10_000_000, 0, 4500, true},
		{"all token1, centred", 14006, 13400, 14600, 0, 40_000_000, 4500, false},
		{"all token0, no fee", 14006, 13400, 14600, 10_000_000, 0, 0, true},
		{"all token0, 1% pool", 14006, 13400, 14600, 10_000_000, 0, 11500, true},
		{"near lower end", 13410, 13400, 14600, 5_000_000, 0, 4500, true},
		{"near upper end", 14590, 13400, 14600, 0, 50_000_000, 4500, false},
		{"negative ticks", -20000, -21000, -19000, 0, 7_000_000, 3000, false},
		{"price 1, wide", 0, -6000, 6000, 1_000_000_000, 0, 3000, true},
		{"mixed, too much token1", 14006, 13400, 14600, 1_000_000, 30_000_000, 4500, false},
	}
	for _, c := range cases {
		plan, left := leftoverBps(t, c.tick, c.lower, c.upper, c.a0, c.a1, c.feePPM)
		if plan.ZeroForOne != c.zeroForOne {
			t.Errorf("%s: ZeroForOne = %v, want %v", c.name, plan.ZeroForOne, c.zeroForOne)
		}
		if plan.AmountIn.IsZero() {
			t.Errorf("%s: no swap planned", c.name)
		}
		if left > 5 {
			t.Errorf("%s: %d bps of value left over, want at most 5", c.name, left)
		}
	}
}

func TestPlanSwapBalancedNeedsNoSwap(t *testing.T) {
	s := gnsmath.TickMathGetSqrtRatioAtTick(14006)
	sa := gnsmath.TickMathGetSqrtRatioAtTick(13400)
	sb := gnsmath.TickMathGetSqrtRatioAtTick(14600)
	a0, a1 := gnsmath.GetAmountsForLiquidity(s, sa, sb, u256.NewUint(1_000_000_000))
	plan := PlanSwap(s, 13400, 14600, a0, a1, 4500, nil)
	// Rounding may ask for a dust swap; it must stay tiny.
	if plan.AmountIn.Gt(u256.NewUint(2)) {
		t.Errorf("balanced amounts: planned swap of %s, want at most 2", plan.AmountIn.ToString())
	}
}

func TestPlanSwapOutsideRange(t *testing.T) {
	// Price under the range: the range wants only token0, so sell all token1.
	s := gnsmath.TickMathGetSqrtRatioAtTick(13000)
	plan := PlanSwap(s, 13400, 14600, u256.NewUint(5), u256.NewUint(700), 3000, nil)
	if plan.ZeroForOne || !plan.AmountIn.Eq(u256.NewUint(700)) {
		t.Errorf("under range: got zeroForOne=%v in=%s, want sell all 700 token1", plan.ZeroForOne, plan.AmountIn.ToString())
	}
	// Price over the range: sell all token0.
	s = gnsmath.TickMathGetSqrtRatioAtTick(15000)
	plan = PlanSwap(s, 13400, 14600, u256.NewUint(900), u256.NewUint(3), 3000, nil)
	if !plan.ZeroForOne || !plan.AmountIn.Eq(u256.NewUint(900)) {
		t.Errorf("over range: got zeroForOne=%v in=%s, want sell all 900 token0", plan.ZeroForOne, plan.AmountIn.ToString())
	}
	// Bad fee or empty range: no swap.
	if p := PlanSwap(s, 13400, 14600, u256.NewUint(900), u256.Zero(), FeeUnit, nil); !p.AmountIn.IsZero() {
		t.Errorf("fee of 100%%: want no swap")
	}
	if p := PlanSwap(s, 14600, 13400, u256.NewUint(900), u256.Zero(), 3000, nil); !p.AmountIn.IsZero() {
		t.Errorf("empty range: want no swap")
	}
}

// leftoverWithImpact runs a plan through the constant-liquidity swap model,
// adds as much liquidity as fits at the price the swap leaves, and returns the
// value left over in basis points of the total.
func leftoverWithImpact(t *testing.T, plan SwapPlan, tick, lower, upper int32, a0, a1 uint64, feePPM uint64, liq *u256.Uint) uint64 {
	t.Helper()
	s := gnsmath.TickMathGetSqrtRatioAtTick(tick)
	amount0 := u256.NewUint(a0)
	amount1 := u256.NewUint(a1)
	out, after := SwapResult(plan.ZeroForOne, plan.AmountIn, s, liq, feePPM)
	if plan.ZeroForOne {
		amount0 = u256.Zero().Sub(amount0, plan.AmountIn)
		amount1 = u256.Zero().Add(amount1, out)
	} else {
		amount1 = u256.Zero().Sub(amount1, plan.AmountIn)
		amount0 = u256.Zero().Add(amount0, out)
	}
	sa := gnsmath.TickMathGetSqrtRatioAtTick(lower)
	sb := gnsmath.TickMathGetSqrtRatioAtTick(upper)
	l := gnsmath.GetLiquidityForAmounts(after, sa, sb, amount0, amount1)
	used0, used1 := gnsmath.GetAmountsForLiquidity(after, sa, sb, l)
	left := u256.Zero().Add(ValueInToken1(u256.Zero().Sub(amount0, used0), after), u256.Zero().Sub(amount1, used1))
	total := u256.Zero().Add(ValueInToken1(amount0, after), amount1)
	return u256.MulDiv(left, u256.NewUint(BpsUnit), total).Uint64()
}

func TestPlanSwapWithImpact(t *testing.T) {
	cases := []struct {
		name               string
		tick, lower, upper int32
		a0, a1             uint64
		feePPM             uint64
		liq                string
	}{
		// Replays the first move on Onyx (block 1740036): 2.087 GNOT out of a
		// position below its range, into a pool with about 840M liquidity.
		{"onyx move 1", 13765, 13400, 14000, 2_086_800, 0, 11500, "840100000"},
		{"thin pool, sell token1", 14100, 13800, 14400, 0, 9_000_000, 11500, "300000000"},
		{"thin pool, sell token0", 14100, 13800, 14400, 4_000_000, 0, 4500, "200000000"},
		{"deep pool", 14006, 13400, 14600, 10_000_000, 0, 4500, "4528381863982806"},
	}
	for _, c := range cases {
		liq := u256.MustFromDecimal(c.liq)
		s := gnsmath.TickMathGetSqrtRatioAtTick(c.tick)
		naive := PlanSwap(s, c.lower, c.upper, u256.NewUint(c.a0), u256.NewUint(c.a1), c.feePPM, nil)
		aware := PlanSwap(s, c.lower, c.upper, u256.NewUint(c.a0), u256.NewUint(c.a1), c.feePPM, liq)
		naiveLeft := leftoverWithImpact(t, naive, c.tick, c.lower, c.upper, c.a0, c.a1, c.feePPM, liq)
		awareLeft := leftoverWithImpact(t, aware, c.tick, c.lower, c.upper, c.a0, c.a1, c.feePPM, liq)
		if aware.ZeroForOne != naive.ZeroForOne {
			t.Errorf("%s: impact changed the swap direction", c.name)
		}
		if awareLeft > 2 {
			t.Errorf("%s: %d bps left over with impact-aware plan, want at most 2 (naive plan left %d)", c.name, awareLeft, naiveLeft)
		}
		if awareLeft > naiveLeft {
			t.Errorf("%s: impact-aware plan left more (%d bps) than the naive one (%d bps)", c.name, awareLeft, naiveLeft)
		}
	}
}

func TestSwapResultMatchesPoolMath(t *testing.T) {
	// Selling token0 then buying it back at the price reached returns close
	// to the start when there is no fee.
	liq := u256.NewUint(1_000_000_000)
	s := gnsmath.TickMathGetSqrtRatioAtTick(14006)
	out, after := SwapResult(true, u256.NewUint(1_000_000), s, liq, 0)
	back, end := SwapResult(false, out, after, liq, 0)
	if back.Gt(u256.NewUint(1_000_000)) || back.Lt(u256.NewUint(999_990)) {
		t.Errorf("round trip returned %s token0, want about 1000000", back.ToString())
	}
	if TicksApart(gnsmath.TickMathGetTickAtSqrtRatio(end), 14006) > 1 {
		t.Errorf("round trip ended at tick %d, want 14006", gnsmath.TickMathGetTickAtSqrtRatio(end))
	}
	// Against GnoSwap's own math: liquidity L on a wide range holds amounts
	// that shift by exactly what the model says when the price moves.
	sa := gnsmath.TickMathGetSqrtRatioAtTick(-887200)
	sb := gnsmath.TickMathGetSqrtRatioAtTick(887200)
	x0, y0 := gnsmath.GetAmountsForLiquidity(s, sa, sb, liq)
	x1, y1 := gnsmath.GetAmountsForLiquidity(after, sa, sb, liq)
	gotIn := u256.Zero().Sub(x1, x0)
	gotOut := u256.Zero().Sub(y0, y1)
	if absDiff(gotIn, u256.NewUint(1_000_000)).Gt(u256.NewUint(2)) {
		t.Errorf("pool math took in %s token0, model sold 1000000", gotIn.ToString())
	}
	if absDiff(gotOut, out).Gt(u256.NewUint(2)) {
		t.Errorf("pool math paid out %s token1, model says %s", gotOut.ToString(), out.ToString())
	}
}

func absDiff(a, b *u256.Uint) *u256.Uint {
	if a.Gt(b) {
		return u256.Zero().Sub(a, b)
	}
	return u256.Zero().Sub(b, a)
}

func TestMinOut(t *testing.T) {
	one := gnsmath.TickMathGetSqrtRatioAtTick(0) // price exactly 1
	if got := MinOut(true, u256.NewUint(1_000_000), one, 0, 0); !got.Eq(u256.NewUint(1_000_000)) {
		t.Errorf("no fee, no slippage: got %s, want 1000000", got.ToString())
	}
	if got := MinOut(true, u256.NewUint(1_000_000), one, 3000, 100); !got.Eq(u256.NewUint(987_030)) {
		t.Errorf("0.3%% fee, 1%% slippage: got %s, want 987030", got.ToString())
	}
	if got := MinOut(false, u256.NewUint(1_000_000), one, 3000, 100); !got.Eq(u256.NewUint(987_030)) {
		t.Errorf("selling token1 at price 1: got %s, want 987030", got.ToString())
	}
	// At tick 14006 one token0 is about 4.06 token1.
	s := gnsmath.TickMathGetSqrtRatioAtTick(14006)
	got := MinOut(true, u256.NewUint(1_000_000), s, 0, 0).Uint64()
	if got < 4_050_000 || got > 4_065_000 {
		t.Errorf("price at tick 14006: got %d, want about 4.057e6", got)
	}
	back := MinOut(false, u256.NewUint(got), s, 0, 0).Uint64()
	if back < 999_990 || back > 1_000_000 {
		t.Errorf("round trip: got %d, want about 1e6", back)
	}
	if got := MinOut(true, u256.NewUint(1), one, FeeUnit, 0); !got.IsZero() {
		t.Errorf("fee of 100%%: want 0")
	}
	if got := MinOut(true, u256.NewUint(1), one, 0, BpsUnit); !got.IsZero() {
		t.Errorf("slippage of 100%%: want 0")
	}
}

func TestBps(t *testing.T) {
	if got := Bps(u256.NewUint(1_000_000), 5); !got.Eq(u256.NewUint(500)) {
		t.Errorf("Bps 5: got %s", got.ToString())
	}
	if got := LessBps(u256.NewUint(1_000_000), 50); !got.Eq(u256.NewUint(995_000)) {
		t.Errorf("LessBps 50: got %s", got.ToString())
	}
	if got := LessBps(u256.NewUint(1_000_000), BpsUnit); !got.IsZero() {
		t.Errorf("LessBps 100%%: got %s", got.ToString())
	}
}

func TestFormatting(t *testing.T) {
	cases := []struct {
		v    uint64
		d    int
		want string
	}{
		{1_500_000, 6, "1.5"},
		{5, 6, "0.000005"},
		{0, 6, "0"},
		{1_000_000, 6, "1"},
		{123, 0, "123"},
		{40_573_000, 6, "40.573"},
	}
	for _, c := range cases {
		if got := FormatFixed(u256.NewUint(c.v), c.d); got != c.want {
			t.Errorf("FormatFixed(%d, %d) = %q, want %q", c.v, c.d, got, c.want)
		}
	}
	if got := PriceAtTick(0, 4, 0); got != "1" {
		t.Errorf("PriceAtTick(0) = %q, want 1", got)
	}
	if got := PriceAtTick(14006, 4, 0); !strings.HasPrefix(got, "4.05") {
		t.Errorf("PriceAtTick(14006) = %q, want 4.05...", got)
	}
	if got := PriceAtTick(14006, 4, 2); !strings.HasPrefix(got, "405.") {
		t.Errorf("PriceAtTick(14006, shift 2) = %q, want 405...", got)
	}
	if TicksApart(-5, 7) != 12 || TicksApart(7, -5) != 12 {
		t.Errorf("TicksApart wrong")
	}
}
