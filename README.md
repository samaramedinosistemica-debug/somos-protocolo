# SOMOS Access Protocol

**Programmable access to real-world spaces, powered by Solana and IoT.**

SOMOS Access Protocol connects blockchain-based access credentials to physical smart locks, enabling programmable access to wellness, hospitality and shared spaces.

By combining Solana smart contracts with IoT infrastructure, SOMOS explores a model where access authorization, payments and physical infrastructure interact through a transparent, programmable system.

---

## The Problem

Access to physical spaces still depends on fragmented booking, payment and access-control systems.

For independent wellness spaces, hospitality providers and community-based venues, managing access and payments can involve intermediaries, manual processes and disconnected infrastructure.

SOMOS explores how blockchain and IoT can make these interactions more programmable, transparent and interoperable.

## The Solution

SOMOS Access Protocol connects on-chain authorization to physical access infrastructure.

Users interact with the platform through a web application and a Solana wallet. Access credentials and payment logic are handled through the on-chain program, while a relay service communicates authorization events to the physical device.

The project aims to create a programmable infrastructure layer for physical spaces.

## How It Works

1. **Wallet interaction** — Users interact with the platform through a connected Solana wallet.
2. **On-chain authorization** — The Solana program processes access-related instructions.
3. **Event processing** — The relay worker monitors blockchain events and coordinates device communication.
4. **Physical interaction** — The IoT infrastructure receives the authorization signal and interfaces with the smart lock.
5. **Payment logic** — The program supports programmable payment and revenue distribution logic.

## Architecture

- **Solana / Anchor:** On-chain access logic and program instructions.
- **Web application:** User interface, administration and Digital Twin.
- **Relay Worker:** Bridge between blockchain events and IoT communication.
- **ESP32:** Embedded hardware interface for the smart lock.
- **MQTT:** Communication layer between relay infrastructure and device.
- **Digital Twin:** Interface for visualizing device status and interactions.

## Technology Stack

| Layer | Technology |
|---|---|
| Blockchain | Solana Devnet |
| Smart Contracts | Rust / Anchor |
| Frontend | React, TypeScript, Vite, Tailwind |
| IoT Hardware | ESP32 |
| Messaging | MQTT |
| Development | Bun |

## Project Status

SOMOS Access Protocol is an early-stage prototype under development.

The project is being developed and tested using Solana Devnet and IoT components. The planned pilot involves a real-world hospitality and wellness environment in Alagoas, Brazil.

The prototype is intended to demonstrate the interaction between blockchain authorization and physical access infrastructure.

## Vision

SOMOS aims to expand programmable infrastructure for physical spaces, connecting digital ownership, payments and access to real-world environments.

We envision an ecosystem where access to physical spaces becomes programmable, composable and more directly connected to digital infrastructure.

---

**Built on Solana. Connecting digital authorization to physical spaces.**
