// strategy_compliance.nr — reference Noir circuit for M4-ZCE
fn main(
    position_size: Field,
    risk_threshold: Field,
    max_slippage_bps: Field,
    compliance_hash: pub Field,
) {
    assert(position_size <= risk_threshold);
    assert(max_slippage_bps <= 50);
    let h = position_size + risk_threshold + max_slippage_bps;
    assert(h == compliance_hash);
}
