/// <reference types="@testing-library/jest-dom" />
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { test, expect, vi, beforeEach } from "vitest";
import { GuardianList } from "@/components/guardians/GuardianList";

const WALLET = "C" + "B".repeat(55);
const EXISTING_GUARDIAN = "G" + "C".repeat(55);
const NEW_GUARDIAN = "G" + "A".repeat(55);

const mockAddGuardian = vi.fn().mockResolvedValue({
  txHash: "mocktx9876543210abcdef",
  status: "SUCCESS",
});

const mockRemoveGuardian = vi.fn().mockResolvedValue({
  txHash: "mocktxremoved123456",
  status: "SUCCESS",
});

const mockSetThreshold = vi.fn().mockResolvedValue({
  txHash: "mocktxthreshold123",
  status: "SUCCESS",
});

const mockSetTimelock = vi.fn().mockResolvedValue({
  txHash: "mocktxtimelock123",
  status: "SUCCESS",
});

vi.mock("@/hooks/useWallet", () => ({
  isStellarAddress: (value: string) => /^[GC][A-Z2-7]{55}$/.test(value.trim()),
  useWallet: () => ({
    data: {
      exists: true,
      signers: [{ credentialId: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", weight: 1 }],
    },
    isLoading: false,
  }),
}));

vi.mock("@/hooks/usePolicies", () => ({
  useGuardians: () => ({
    data: [EXISTING_GUARDIAN],
    isLoading: false,
  }),
  useRecoveryThreshold: () => ({
    data: 1,
    isLoading: false,
  }),
  useRecoveryTimelock: () => ({
    data: 3600n,
    isLoading: false,
  }),
  useAddGuardian: () => ({
    mutateAsync: mockAddGuardian,
    isPending: false,
  }),
  useRemoveGuardian: () => ({
    mutateAsync: mockRemoveGuardian,
    isPending: false,
  }),
  useSetRecoveryThreshold: () => ({
    mutateAsync: mockSetThreshold,
    isPending: false,
  }),
  useSetRecoveryTimelock: () => ({
    mutateAsync: mockSetTimelock,
    isPending: false,
  }),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

test("renders GuardianList with on-chain threshold, timelock, and guardians", () => {
  render(<GuardianList walletAddress={WALLET} credentialId="cred-456" />);
  expect(screen.getByText("Recovery Guardians")).toBeInTheDocument();
  expect(screen.getByText("Policy Active")).toBeInTheDocument();
  expect(screen.getByText("Recovery Threshold")).toBeInTheDocument();
  expect(screen.getByText("1 of 1")).toBeInTheDocument();
  expect(screen.getByText("1 Hour")).toBeInTheDocument();
  expect(screen.getByText(/Policy Guardian · Verified On-Chain/i)).toBeInTheDocument();
  expect(screen.getByText(/Passkey signer · P-256/i)).toBeInTheDocument();

  const button = screen.getByRole("button", { name: /Add Guardian/i });
  expect(button).not.toBeDisabled();
});

test("opens Add Guardian dialog and submits valid Stellar address", async () => {
  render(<GuardianList walletAddress={WALLET} credentialId="cred-456" />);
  fireEvent.click(screen.getByRole("button", { name: /Add Guardian/i }));

  expect(screen.getByText("Add Recovery Guardian")).toBeInTheDocument();

  const input = screen.getByLabelText(/Guardian Stellar Address/i);
  fireEvent.change(input, { target: { value: NEW_GUARDIAN } });

  fireEvent.click(screen.getByRole("button", { name: /Authorize & Add/i }));

  await waitFor(() => {
    expect(mockAddGuardian).toHaveBeenCalledWith(
      expect.objectContaining({
        walletAddress: WALLET,
        guardianAddress: NEW_GUARDIAN,
        credentialId: "cred-456",
      })
    );
  });
});

test("removes an existing on-chain guardian when remove button is clicked", async () => {
  render(<GuardianList walletAddress={WALLET} credentialId="cred-456" />);
  fireEvent.click(screen.getByTitle("Remove guardian"));

  await waitFor(() => {
    expect(mockRemoveGuardian).toHaveBeenCalledWith(
      expect.objectContaining({
        walletAddress: WALLET,
        guardianAddress: EXISTING_GUARDIAN,
        credentialId: "cred-456",
      })
    );
  });
});
