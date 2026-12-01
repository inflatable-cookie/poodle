//! Fixed-point display rounding shared by Slider and Rating.

/// Format a fixed decimal with `toFixed`'s rule for exact ties.
pub(crate) fn format_fixed_half_up(value: f64, precision: usize) -> String {
    let mut text = format!("{value:.precision$}");
    // An exact decimal half has value |x| = odd / 2^(precision + 1).
    // Scaling by 10^precision multiplies that odd numerator by 5^precision,
    // which preserves it modulo 4. A remainder of 1 means Rust rounded
    // toward the even (lower) magnitude. The last digit can advance without
    // a carry. All other values keep Rust's exact binary-to-decimal rounding.
    let half = 0.5_f64.powi(precision as i32 + 1);
    if value.abs() % (4.0 * half) == half {
        if let Some(digit) = text.pop() {
            text.push(char::from(digit as u8 + 1));
        }
    }
    text
}
