**By the end of this lesson you will be able to:**

- Separate what a quantum computer breaks in a private token from what it leaves intact
- Explain why encrypted history, not proof forgery, is the long-term exposure
- Plan the steps a private token can take today, before post-quantum replacements exist

Module 2 put the quantum question in proof-system terms: SNARKs rest on discrete log, Shor's algorithm solves discrete log, so a large enough quantum computer breaks SNARKs. That is true, and for a proof system it is a manageable problem. For a private token it is the smaller half of the problem.

This lesson takes an eERC-style token apart and asks, piece by piece, what happens the day discrete log on BabyJubJub and BN254 stops being hard. The answer is uneven, and the uneven part is what you need to design for now.

## Where the Timeline Stands

Nobody can give you a date, and you should distrust anyone who does. What has changed is the direction of the estimates. Through 2026, published resource estimates for breaking 256-bit elliptic curves fell to roughly a thousand logical qubits and, depending on the hardware, somewhere between tens of thousands and half a million physical qubits. No machine of that size exists, and no 256-bit curve has been broken.

The policy response has moved faster than the hardware. NIST deprecates quantum-vulnerable public-key algorithms after 2030 and disallows them after 2035. In late 2026 US agencies told operators to accelerate their migration, citing AI-assisted cryptanalysis results that were disclosed privately and have not been published, and flagged elliptic curves below the P-384 size, which includes every curve in this course.

> **Note:** Two different threats are converging here. Quantum computers would break discrete log outright. Cryptanalysis, increasingly AI-assisted, could weaken specific curves sooner. Both point the same way: the elliptic curves under today's private tokens have a shelf life, and planning should start before it is known.

## Breaking It Down Piece by Piece

Assume an attacker who can compute discrete logs on the curves eERC uses. Go through what the token relies on:

| Component | Rests on | After a discrete-log break |
|---|---|---|
| Groth16 soundness | Discrete log and pairings on BN254 | **Broken going forward.** New false proofs can be forged |
| Groth16 zero-knowledge | Nothing computational | **Intact.** Old proofs reveal nothing, even to a quantum attacker |
| Balance digests (`keccak256`) | Hash collision resistance | **Intact,** with at most a reduced security margin |
| In-circuit hashing (Poseidon) | Hash security | **Intact** |
| ElGamal balances and amounts | Discrete log on BabyJubJub | **Broken retroactively.** Every ciphertext ever stored can be decrypted |
| Registered public keys | Discrete log on BabyJubJub | **Broken.** Private keys can be derived from them |

Two rows carry the weight. Soundness fails forward and confidentiality fails backward, and the difference between those two directions is the whole lesson.

::quiz[5082]

---

## Forged Proofs Are a Future Problem

When soundness breaks, an attacker can produce a proof the verifier accepts for a false statement, such as a transfer from a balance that doesn't cover it. That is the same failure as an under-constrained circuit from Module 4, and it is just as silent.

But it only works from the moment the attacker has the capability. Proofs accepted before then were checked against a sound system and stay valid. And the fix is contained: the verifier sits behind an interface, so the token can move to a hash-based proof system, at a higher gas cost, without touching the balances. A token can also keep an emergency brake, such as a pause on private transfers, for the window between a credible warning and the migration.

## Encrypted History Is the Real Exposure

Confidentiality is different, because the data is already public.

Every eERC balance is an ElGamal ciphertext on BabyJubJub. Every user registered a BabyJubJub public key. Every transfer published ciphertexts for the recipient and for the auditor. All of it sits on a ledger that is never pruned and can never be re-encrypted. An attacker who can solve discrete log on BabyJubJub can take any registered public key, derive the private key, and decrypt every balance and amount that key ever received, going back to the first block.

This is **harvest now, decrypt later**: record encrypted data today, read it once the capability arrives. Most systems have to be tapped to be harvested. A blockchain hands the archive to everyone for free.

Two details make it worse for a token with an auditor:

- **The auditor key is a single point of total exposure.** Every transfer encrypts its amount to the auditor's public key, by design. Recovering that one key opens the amount of every transfer the token ever processed.
- **Rotation doesn't reach the past.** Rotating to a new key protects future ciphertexts. Everything already encrypted under the old key stays exactly as exposed as before.

Compare this with the Pedersen commitments from Module 3. Pedersen hiding is perfect: a commitment is consistent with every possible value, so even unlimited computing power cannot say which one it holds. ElGamal has no such property. A ciphertext determines its plaintext completely, and only the hardness of discrete log stands in the way. eERC uses ElGamal because the recipient has to be able to decrypt, and that requirement is exactly what makes the history recoverable by anyone else who can solve the same problem.

::quiz[5083]

---

## A Case Study from Zcash

Zcash ran into the same problem with shielded transactions and published its reasoning. Its notes are encrypted with symmetric encryption that resists quantum attack, but the symmetric key is derived through an elliptic-curve key exchange, and the ephemeral public key needed for that exchange is stored on-chain next to the note. A quantum attacker who knows a recipient's address could re-derive the key and read old notes, amounts and memos included. Zcash's own assessment is that this retroactive loss of privacy, rather than theft, is its most pressing quantum danger.

Its response came in stages: first a shielded pool from which funds can be *recovered* if a quantum attack arrives (recoverable, not yet resistant), then a post-quantum key exchange based on ML-KEM, then a fully post-quantum shielded pool planned for 2027. The order is instructive. Protecting funds came first because it can be done with today's tools. Protecting confidentiality takes new cryptography, and nothing can fix the ciphertexts already published.

## What You Can Do Today

There is no drop-in post-quantum replacement for ElGamal-style encrypted balances yet, so the goal for now is to limit and plan, not to solve:

1. **Decide how long the data has to stay secret.** Salaries, positions, and counterparty relationships may need decades of confidentiality. Promotional token balances may need weeks. If the required horizon runs past the plausible quantum timeline, an on-chain ciphertext is the wrong place for that data, whatever the proof system.
2. **Put less on-chain.** Amounts are unavoidable in a private token. Memos, references, and metadata are not, and they inherit the same exposure.
3. **Limit what one key can open.** Per-period auditor keys, or an auditor key split across parties with threshold decryption as the next lesson describes, reduce how much history any single recovered key reveals. They don't eliminate the exposure, but they shrink it.
4. **Keep the proof system swappable.** A verifier behind an interface, with the upgrade path tested, turns a soundness break into a migration instead of an incident.
5. **Plan the encryption migration.** When a post-quantum scheme for encrypted balances is ready, current balances can be re-encrypted under it. History can't. Knowing that now tells you which data to keep off-chain until then.
6. **Say it plainly.** Users, auditors, and regulators should hear that on-chain confidentiality on elliptic curves is time-limited. It is a stronger position than letting them assume otherwise.

> **Warning:** Don't overcorrect. A quantum-safe hash or signature somewhere in the stack does not make the token's confidentiality quantum-safe. The ciphertexts are the exposure, and only a change of encryption scheme addresses them.

::quiz[5084]

---

In the **next section**, we'll close out the course by looking at the technologies moving in alongside ZK, including the post-quantum designs being built to replace what this lesson breaks.
