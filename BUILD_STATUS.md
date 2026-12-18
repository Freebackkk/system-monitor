# v0.3.1 verification status

- PASS: v0.2.0 Windows CI #3, including unsigned NSIS test artifact.
- PASS: v0.3.0 Windows compilation, GPU aggregation tests and NSIS build via GitHub Actions #4.
- PENDING: v0.3.1 Windows startup smoke test, compilation and NSIS build.
- NOT VERIFIED: physical Windows GPU metrics, multi-adapter systems and driver-specific counter support.
- NOT VERIFIED: end-to-end signed updates, settings persistence through update and installer restart.
- GPU temperature and clock sensors are not implemented; disk/network monitoring are pending.
- No stable release or signing keys have been published. The first signed release must be installed before automatic updating is available.
