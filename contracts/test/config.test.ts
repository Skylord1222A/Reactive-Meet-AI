import { expect } from "chai";
import path from "node:path";
import { Wallet } from "ethers";
import { REPO_ROOT, resolveDeploymentsPath } from "../scripts/lib/deployments";
import { resolveEvaluatorAddress } from "../scripts/lib/evaluator";

const EXPECTED = path.join(REPO_ROOT, "shared", "deployments.json");

describe("deployment configuration", () => {
  it("defaults to <repo>/shared/deployments.json", () => {
    expect(resolveDeploymentsPath(undefined)).to.equal(EXPECTED);
    expect(resolveDeploymentsPath("")).to.equal(EXPECTED);
  });

  it("resolves the documented relative path against the repo root, not the cwd", () => {
    expect(resolveDeploymentsPath("./shared/deployments.json")).to.equal(EXPECTED);
    expect(resolveDeploymentsPath("shared/deployments.json")).to.equal(EXPECTED);
  });

  it("keeps absolute paths untouched", () => {
    const custom = path.join(REPO_ROOT, "tmp", "custom.json");
    expect(resolveDeploymentsPath(custom)).to.equal(custom);
  });
});

describe("evaluator resolution", () => {
  const key = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d";
  const address = new Wallet(key).address;

  it("fails clearly when neither an address nor a key is configured", () => {
    expect(() => resolveEvaluatorAddress({})).to.throw(/no evaluator configured/);
    expect(() => resolveEvaluatorAddress({ EVALUATOR_ADDRESS: "  ", EVALUATOR_PRIVATE_KEY: "" })).to.throw(
      /no evaluator configured/
    );
  });

  it("accepts an explicit address", () => {
    expect(resolveEvaluatorAddress({ EVALUATOR_ADDRESS: address })).to.equal(address);
  });

  it("derives the address from the evaluator key", () => {
    expect(resolveEvaluatorAddress({ EVALUATOR_PRIVATE_KEY: key })).to.equal(address);
    expect(resolveEvaluatorAddress({ EVALUATOR_PRIVATE_KEY: key, EVALUATOR_ADDRESS: address })).to.equal(
      address
    );
  });

  it("rejects a mismatched address/key pair", () => {
    expect(() =>
      resolveEvaluatorAddress({
        EVALUATOR_PRIVATE_KEY: key,
        EVALUATOR_ADDRESS: Wallet.createRandom().address,
      })
    ).to.throw(/does not match/);
  });

  it("rejects the zero address", () => {
    expect(() => resolveEvaluatorAddress({ EVALUATOR_ADDRESS: "0x0000000000000000000000000000000000000000" })).to.throw(
      /zero address/
    );
  });
});
