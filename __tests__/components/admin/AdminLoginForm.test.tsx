/// <reference types="@testing-library/jest-dom" />
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, test, expect, vi, beforeEach } from "vitest";
import { AdminLoginForm } from "@/components/admin/AdminLoginForm";

describe("AdminLoginForm", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  test("shows unconfigured warning and disables input when configured=false", () => {
    render(<AdminLoginForm configured={false} />);
    expect(screen.getByText(/is not set in this environment/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Operator Password/i)).toBeDisabled();
    expect(screen.getByRole("button", { name: /Sign In to Admin/i })).toBeDisabled();
  });

  test("submits password and displays error on 401", async () => {
    const fetchMock = vi.spyOn(global, "fetch").mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ error: "Invalid password (4 attempts remaining)." }),
    } as Response);

    render(<AdminLoginForm configured={true} />);
    fireEvent.change(screen.getByLabelText(/Operator Password/i), {
      target: { value: "wrong-pass" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Sign In to Admin/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/admin/auth/login",
        expect.objectContaining({ method: "POST" })
      );
      expect(screen.getByText(/Invalid password/i)).toBeInTheDocument();
    });
  });
});
