package handlers

import "testing"

func TestNormalizeMpesaPhone(t *testing.T) {
	tests := []struct {
		name      string
		input     string
		expected  string
		wantError bool
	}{
		{name: "local format", input: "0712 345 678", expected: "254712345678"},
		{name: "international format", input: "+254-712-345-678", expected: "254712345678"},
		{name: "invalid country code", input: "+1 212 555 0100", wantError: true},
		{name: "invalid length", input: "071234567", wantError: true},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			actual, err := normalizeMpesaPhone(test.input)
			if test.wantError {
				if err == nil {
					t.Fatalf("expected an error for %q", test.input)
				}
				return
			}
			if err != nil {
				t.Fatalf("normalizeMpesaPhone(%q): %v", test.input, err)
			}
			if actual != test.expected {
				t.Fatalf("normalizeMpesaPhone(%q) = %q, want %q", test.input, actual, test.expected)
			}
		})
	}
}
