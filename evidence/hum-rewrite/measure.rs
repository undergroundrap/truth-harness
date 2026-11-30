use std::hint::black_box;
use std::time::Instant;

include!(env!("HUM_MEASUREMENT_INPUTS"));

fn elapsed(digest: fn(&[u8]) -> Option<[u8; 32]>, bytes: &[u8], iterations: usize) -> u128 {
    let started = Instant::now();
    for _ in 0..iterations {
        black_box(digest(black_box(bytes)).expect("fixed input length"));
    }
    started.elapsed().as_nanos()
}

fn main() {
    println!("[");
    let mut first = true;
    for &(size, iterations) in CASES {
        let input: Vec<u8> = (0..size).map(|i| (i.wrapping_mul(73) ^ (i >> 8)) as u8).collect();
        let expected = baseline::digest(&input);
        assert!(expected.is_some() && candidate::digest(&input) == expected);
        for _ in 0..64 {
            let _ = black_box(baseline::digest(black_box(&input)));
            let _ = black_box(candidate::digest(black_box(&input)));
        }
        for round in 0..ROUNDS {
            let (base, changed) = if round % 2 == 0 {
                let base = elapsed(baseline::digest, &input, iterations);
                let changed = elapsed(candidate::digest, &input, iterations);
                (base, changed)
            } else {
                let changed = elapsed(candidate::digest, &input, iterations);
                let base = elapsed(baseline::digest, &input, iterations);
                (base, changed)
            };
            if !first {
                println!(",");
            }
            first = false;
            print!(
                "  {{\"bytes\":{size},\"iterations\":{iterations},\"round\":{round},\"baselineNs\":{base},\"candidateNs\":{changed}}}"
            );
        }
    }
    println!("\n]");
}
