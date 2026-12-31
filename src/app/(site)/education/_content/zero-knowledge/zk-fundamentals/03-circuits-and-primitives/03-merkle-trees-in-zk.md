**By the end of this lesson you will be able to:**

- Build a Merkle membership proof and verify it inside a circuit
- Explain what a nullifier prevents and why it reveals nothing
- Distinguish a tree's capacity from its actual anonymity set

Suppose a contract needs to know that you belong to an approved group, and nothing else beyond that. Not which member you are, and not your position in the list.

A Merkle tree plus a ZK proof answers exactly that question, and it's one of the most reusable patterns in the field. Privacy coins use it to prove a coin exists in the UTXO set, anonymous credentials use it to prove group membership, and private voting uses it to prove eligibility.

> **Note:** eERC itself does **not** use Merkle trees. Its five circuits - registration, mint, transfer, withdraw, and burn - work on encrypted balances held per account, so there is no set to prove membership in. We cover the pattern here because it is foundational to the wider ZK ecosystem and because you will meet it in almost any other privacy protocol you read. Where eERC *does* overlap is the nullifier idea in the second half of this lesson: its mint circuit takes a `NullifierHash` bound to the chain ID to stop a mint being replayed.

## How a Merkle Tree Is Built

A Merkle tree of depth `d` has 2ᵈ leaves. Each leaf holds a value; each internal node holds `Hash(left, right)`. The root is a single value that commits to every leaf, so changing one leaf changes the root.

```text
                    Root = H(H01, H23)
                   /                  \
       *H01 = H(H0, H1)          H23 = H(H2, H3)
         /          \              /          \
  H0 = H(L0, L1) *H1 = H(L2, L3)  H2 = H(L4, L5)  H3 = H(L6, L7)
     /    \          /    \          /    \          /    \
   L0     L1      [L2]    L3       L4     L5       L6     L7
```

## Merkle Proofs

A **Merkle proof**, also called an authentication path, shows that a specific leaf is in the tree. It is the list of sibling values along the path from that leaf to the root.

Take the leaf [L2] in the tree above (its path to the root is marked with *). To prove it belongs, you supply:

1. L2 itself
2. L3, its sibling
3. H0, the sibling of the node above
4. H23, the sibling at the next level

The verifier recomputes upward: `H(L2, L3)` gives H1, then `H(H0, H1)` gives H01, then `H(H01, H23)` gives the root. If that matches the published root, L2 is in the tree.

The proof is `d` hashes, logarithmic in the number of leaves. A tree with a million leaves needs twenty.

---

## Why This Matters for ZK

Everything above happens in public. The useful move is doing the same recomputation *inside a circuit*.

1. The set of authorized values is stored as leaves. The root is published on-chain, and it is the only public value.
2. A user generates a proof that they know a leaf and an authentication path leading to that root.
3. The contract verifies against the root.

The contract learns that the prover is in the set. It does not learn which member, because the leaf and the entire path were private inputs.

Your **anonymity set** is the number of leaves actually filled, not the tree's capacity. A depth-20 tree can hold about a million members, but if only four have been added, the prover is one of four. Capacity is a ceiling on anonymity, never a measure of it - a point we return to when we look at incremental trees below.

::quiz[5035]

---

## Implementing It in Circom

Here's the core of a Merkle verification template. Read the warning underneath it too, since the two go together.

```text
template MerkleProof(depth) {
    signal input leaf;
    signal input pathElements[depth];
    signal input pathIndices[depth];
    signal output root;

    signal hashes[depth + 1];
    hashes[0] <== leaf;

    component hashers[depth];

    for (var i = 0; i < depth; i++) {
        // pathIndices[i] is a bit: 0 = current hash on the left, 1 = on the right
        hashers[i] = Poseidon(2);
        hashers[i].inputs[0] <== hashes[i] + pathIndices[i] * (pathElements[i] - hashes[i]);
        hashers[i].inputs[1] <== pathElements[i] + pathIndices[i] * (hashes[i] - pathElements[i]);

        hashes[i + 1] <== hashers[i].out;
    }

    root <== hashes[depth];
}
```

The inputs are the claimed leaf, the sibling values, and one bit per level saying whether the running hash goes on the left or the right. The output is the computed root, which the contract compares against the one it stores.

The two `inputs` lines are a branchless swap. When `pathIndices[i]` is 0 they evaluate to `(hashes[i], pathElements[i])`; when it is 1 they evaluate to `(pathElements[i], hashes[i])`. Standard arithmetic selection, exactly as described in the circuits lesson.

> **Warning:** **Before reading on: that circuit is unsound.** It compiles, and every honest test passes. Someone supplying a dishonest witness can forge membership for a leaf that was never in the tree.
>
> Go back and look at the loop again. The comment on the first line of it claims `pathIndices[i]` is a bit - but a comment is not a constraint. Where is that actually enforced? Work out what a prover could set `pathIndices[i]` to, and what the two `inputs` lines then compute. Give it a minute before continuing; the whole skill this lesson is teaching is noticing an absence, and the answer below is worth much less if you read it first.

**The answer.** Nothing constrains `pathIndices[i]` to be a bit. Signals are field elements, not booleans, so nothing stops a prover setting it to 7, or to any other field element. Feed an arbitrary value into that selection expression and the two hasher inputs become arbitrary linear combinations of the leaf and the sibling, which means the prover can steer the computed root wherever they want.

The missing line is one constraint per level:

```text
pathIndices[i] * (pathIndices[i] - 1) === 0;
```

That product is zero only when `pathIndices[i]` is 0 or 1, so it rules out every other field element. Add it as the first statement inside the loop.

> **Warning:** **Where this bug comes from in practice.**
>
> Be careful about where you look for a ready-made version. The widely copied `DualMux` comes from tornado-core's `merkleTree.circom`, and it does include the constraint. circomlib's nearest equivalent, `Switcher` in `switcher.circom`, does **not** constrain its selector to be binary - that is left to the caller. Copying a selector from either source without checking, or writing your own, is how this bug gets shipped.

This is a live example of the under-constrained bug from the previous lesson. The circuit compiles and every honest test passes either way, and the difference only shows up when someone dishonest supplies the witness.

## Constraint Cost

Each level costs one two-input Poseidon hash, around 240 constraints in circomlib, plus a handful for the selection and the boolean check. Call it roughly 260 per level.

| Depth | Max leaves | Path hashes | Approx. constraints |
|---|---|---|---|
| 10 | 1,024 | 10 | ~2,600 |
| 16 | 65,536 | 16 | ~4,200 |
| 20 | 1,048,576 | 20 | ~5,200 |
| 32 | 4.3 billion | 32 | ~8,300 |

Depth 20 supports over a million members for about 5,200 constraints, which is cheap enough to embed in a larger circuit without much thought. Dropping a membership proof into an eERC transfer circuit adds roughly that much on top of the transfer's own cost.

Most privacy applications land between depth 20 and 32. Going deeper buys capacity you probably don't need, and you pay for it on every proof.

::quiz[5036]

---

## Incremental Trees

A textbook Merkle tree assumes every leaf exists. At depth 20 that means a million leaves whether you have a million members or four.

The **Incremental Merkle Tree (IMT)** is the standard answer, and it optimizes for members being added over time instead of known upfront:

- Empty positions are not stored; a precomputed default hash stands in for them at each level.
- Adding a leaf only recomputes the path from that leaf to the root.
- On-chain storage grows with the number of insertions, not with the tree's capacity.

**LeanIMT** goes further by removing the default hashes entirely. Depth is dynamic rather than fixed, and a node with no right sibling is promoted to the next level as-is instead of being hashed against a zero value. That saves a hash per level on the right edge of the tree and avoids having to pick a maximum capacity upfront.

For an on-chain tree, an insertion means recomputing `depth` hashes and writing one root. With Poseidon implemented in Solidity that is expensive, on the order of half a million gas at depth 20. Individual leaf values are usually emitted as events instead of stored, since off-chain indexers can reconstruct the tree from the event log and the contract only ever needs the root.

That gas figure is one of the strongest arguments for a custom L1 with a Poseidon precompile, which Module 5 comes back to.

## Nullifiers

Membership proofs have a gap: nothing stops a member from using the same proof twice. For spending a token or casting a vote, you need it to work exactly once.

A **nullifier** closes it. It is a value derived from the member's secret, unique per member per action, that reveals nothing about who produced it.

```text
secret key (private) --+
                       +--> Poseidon(sk, actionId) --> nullifier --> seen before?
action id (public) ----+                                              |
                                                     yes: reject (double spend)
                                                     no:  accept, record nullifier
```

The flow is:

1. The member computes `nullifier = Poseidon(sk, actionId)`.
2. The circuit proves both that the member is in the tree **and** that the nullifier was derived correctly from the same secret that produced their leaf.
3. The contract checks the proof, then checks whether it has seen this nullifier.
4. Seen before means reject. New means accept and record it.

The binding in step 2 is what makes this work. If the circuit proved membership and nullifier derivation independently, a prover could pair a valid membership proof with a nullifier derived from a different secret and spend indefinitely.

Because a hash is one-way, the nullifier says nothing about which member produced it. Because the derivation is deterministic, that member cannot produce a second one for the same action.

### In practice

Tornado-style mixers are the canonical deployment of this exact pattern: a deposit inserts a leaf, a withdrawal proves membership and reveals a nullifier, and the contract rejects any nullifier it has already recorded - one-time use without the contract ever learning whose deposit it was. Systems in the eERC family reach for the same primitive wherever an action must be both unlinkable and one-time, such as claiming a private mint; flows that are already tied to a visible `msg.sender`, like unwrapping back to plain ERC-20, can rely on ordinary balance accounting instead.

::quiz[5037]

---

Merkle trees let you hide *which* member you are. In the **next section**, we'll cover hiding *how much* you hold, which needs a different set of tools.
