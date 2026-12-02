// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @title HSPGateway — MandatePay settlement gateway (self-implemented HSP model)
/// @notice Implements the HashKey Settlement Platform (HSP) model as described in
/// HashKey's public material: a Payment Mandate (EIP-712 signed authorisation)
/// is verified and executed on-chain by the Gateway, producing an auditable
/// SettlementReceipt. This is NOT the official hosted HSP Gateway (permissioned,
/// no public testnet address); it is an independent on-chain implementation of
/// the same mandate -> verify -> execute -> receipt model, built for the
/// HSK Chain Horizon Seoul hackathon (Track 2: Agent Payments).
/// Token-agnostic: any ERC-20 can be settled (testnet: mock tUSDC; real HSK
/// testnet USDC 0x8FE3cB719Ee4410E236Cd6b72ab1fCDC06eF53c6 works by changing
/// one config line once testnet USDC is obtained).
interface IERC20 {
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
    function balanceOf(address account) external view returns (uint256);
    function allowance(address owner, address spender) external view returns (uint256);
}

contract HSPGateway {
    // ---------- EIP-712 ----------
    bytes32 public constant DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    bytes32 public constant MANDATE_TYPEHASH = keccak256(
        "Mandate(address payer,address payee,address token,uint256 amount,uint256 nonce,uint256 validAfter,uint256 validBefore,bytes32 taskId,bytes32 policyHash,uint256 dailyCap)"
    );
    bytes32 public constant RECURRING_TYPEHASH = keccak256(
        "RecurringMandate(address payer,address payee,address token,uint256 amount,uint256 nonce,uint256 validAfter,uint256 validBefore,bytes32 taskId,bytes32 policyHash,uint256 dailyCap,uint256 maxExecutions,uint256 intervalSeconds)"
    );
    bytes32 public immutable DOMAIN_SEPARATOR;
    string public constant NAME = "MandatePay HSP Gateway";
    string public constant VERSION = "1";

    // ---------- Types ----------
    struct Mandate {
        address payer;
        address payee;
        address token;
        uint256 amount;
        uint256 nonce;
        uint256 validAfter;
        uint256 validBefore;
        bytes32 taskId;
        bytes32 policyHash;
        uint256 dailyCap;
    }

    struct RecurringMandate {
        address payer;
        address payee;
        address token;
        uint256 amount;
        uint256 nonce;
        uint256 validAfter;
        uint256 validBefore;
        bytes32 taskId;
        bytes32 policyHash;
        uint256 dailyCap;
        uint256 maxExecutions;
        uint256 intervalSeconds;
    }

    struct Receipt {
        bytes32 mandateHash;
        address payer;
        address payee;
        address token;
        uint256 amount;
        uint256 timestamp;
        uint256 blockNumber;
        uint256 executionIndex;
    }

    // ---------- State ----------
    mapping(address => mapping(uint256 => bool)) public nonceUsed; // payer => nonce
    mapping(address => mapping(address => mapping(uint256 => uint256))) public dailySpent; // payer => token => day => amount
    mapping(bytes32 => Receipt) public receipts;
    mapping(bytes32 => uint256) public recurringExecutions; // recurring mandate hash => count
    mapping(bytes32 => uint256) public recurringLastExecuted; // recurring mandate hash => timestamp

    // ---------- Events ----------
    event SettlementReceipt(
        bytes32 indexed mandateHash,
        address indexed payer,
        address indexed payee,
        address token,
        uint256 amount,
        uint256 timestamp
    );
    event RecurringExecuted(bytes32 indexed mandateHash, uint256 executionIndex, uint256 timestamp);

    // ---------- Errors ----------
    error InvalidSignature();
    error NonceUsed();
    error NotYetValid();
    error Expired();
    error DailyCapExceeded();
    error TransferFailed();
    error MaxExecutionsReached();
    error IntervalNotElapsed();
    error BadSignatureLength();

    constructor() {
        DOMAIN_SEPARATOR = keccak256(
            abi.encode(
                DOMAIN_TYPEHASH,
                keccak256(bytes(NAME)),
                keccak256(bytes(VERSION)),
                block.chainid,
                address(this)
            )
        );
    }

    // ---------- Hashing / recovery ----------
    function hashMandate(Mandate calldata m) public pure returns (bytes32) {
        return
            keccak256(
                abi.encode(
                    MANDATE_TYPEHASH,
                    m.payer,
                    m.payee,
                    m.token,
                    m.amount,
                    m.nonce,
                    m.validAfter,
                    m.validBefore,
                    m.taskId,
                    m.policyHash,
                    m.dailyCap
                )
            );
    }

    function hashRecurringMandate(RecurringMandate calldata m) public pure returns (bytes32) {
        return
            keccak256(
                abi.encode(
                    RECURRING_TYPEHASH,
                    m.payer,
                    m.payee,
                    m.token,
                    m.amount,
                    m.nonce,
                    m.validAfter,
                    m.validBefore,
                    m.taskId,
                    m.policyHash,
                    m.dailyCap,
                    m.maxExecutions,
                    m.intervalSeconds
                )
            );
    }

    function _recover(bytes32 structHash, bytes calldata sig) internal view returns (address) {
        if (sig.length != 65) revert BadSignatureLength();
        bytes32 r;
        bytes32 s;
        uint8 v;
        assembly {
            r := calldataload(sig.offset)
            s := calldataload(add(sig.offset, 32))
            v := byte(0, calldataload(add(sig.offset, 64)))
        }
        if (v < 27) v += 27;
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", DOMAIN_SEPARATOR, structHash));
        return ecrecover(digest, v, r, s);
    }

    // ---------- One-off settlement ----------
    function settle(Mandate calldata m, bytes calldata signature)
        external
        returns (bytes32 mandateHash)
    {
        mandateHash = hashMandate(m);
        if (_recover(mandateHash, signature) != m.payer) revert InvalidSignature();
        if (nonceUsed[m.payer][m.nonce]) revert NonceUsed();
        if (block.timestamp < m.validAfter) revert NotYetValid();
        if (block.timestamp > m.validBefore) revert Expired();
        uint256 day = block.timestamp / 1 days;
        if (dailySpent[m.payer][m.token][day] + m.amount > m.dailyCap) revert DailyCapExceeded();

        nonceUsed[m.payer][m.nonce] = true;
        dailySpent[m.payer][m.token][day] += m.amount;
        if (!IERC20(m.token).transferFrom(m.payer, m.payee, m.amount)) revert TransferFailed();

        receipts[mandateHash] = Receipt(
            mandateHash,
            m.payer,
            m.payee,
            m.token,
            m.amount,
            block.timestamp,
            block.number,
            0
        );
        emit SettlementReceipt(mandateHash, m.payer, m.payee, m.token, m.amount, block.timestamp);
    }

    /// @notice View-only pre-check for sellers: returns (ok, reason). The demo
    /// shows rejections via this call AND via the reverting settle() tx
    /// (a reverting tx cannot emit an event, so rejection reasons are surfaced
    /// here and in the revert error instead of a MandateRejected event).
    function verifyMandate(Mandate calldata m, bytes calldata signature)
        external
        view
        returns (bool ok, string memory reason)
    {
        bytes32 h = hashMandate(m);
        if (_recover(h, signature) != m.payer) return (false, "invalid signature");
        if (nonceUsed[m.payer][m.nonce]) return (false, "nonce used");
        if (block.timestamp < m.validAfter) return (false, "not yet valid");
        if (block.timestamp > m.validBefore) return (false, "expired");
        uint256 day = block.timestamp / 1 days;
        if (dailySpent[m.payer][m.token][day] + m.amount > m.dailyCap)
            return (false, "daily cap exceeded");
        if (IERC20(m.token).allowance(m.payer, address(this)) < m.amount)
            return (false, "allowance too low");
        if (IERC20(m.token).balanceOf(m.payer) < m.amount) return (false, "balance too low");
        return (true, "");
    }

    // ---------- Recurring settlement (subscription between agents) ----------
    function settleRecurring(RecurringMandate calldata m, bytes calldata signature)
        external
        returns (bytes32 mandateHash)
    {
        mandateHash = hashRecurringMandate(m);
        if (_recover(mandateHash, signature) != m.payer) revert InvalidSignature();
        if (block.timestamp < m.validAfter) revert NotYetValid();
        if (block.timestamp > m.validBefore) revert Expired();

        uint256 executed = recurringExecutions[mandateHash];
        if (executed >= m.maxExecutions) revert MaxExecutionsReached();
        if (executed > 0) {
            if (block.timestamp < recurringLastExecuted[mandateHash] + m.intervalSeconds)
                revert IntervalNotElapsed();
        } else {
            // First execution consumes the mandate nonce (one nonce per subscription).
            if (nonceUsed[m.payer][m.nonce]) revert NonceUsed();
            nonceUsed[m.payer][m.nonce] = true;
        }

        uint256 day = block.timestamp / 1 days;
        if (dailySpent[m.payer][m.token][day] + m.amount > m.dailyCap) revert DailyCapExceeded();

        dailySpent[m.payer][m.token][day] += m.amount;
        recurringExecutions[mandateHash] = executed + 1;
        recurringLastExecuted[mandateHash] = block.timestamp;
        if (!IERC20(m.token).transferFrom(m.payer, m.payee, m.amount)) revert TransferFailed();

        receipts[mandateHash] = Receipt(
            mandateHash,
            m.payer,
            m.payee,
            m.token,
            m.amount,
            block.timestamp,
            block.number,
            executed + 1
        );
        emit SettlementReceipt(mandateHash, m.payer, m.payee, m.token, m.amount, block.timestamp);
        emit RecurringExecuted(mandateHash, executed + 1, block.timestamp);
    }
}
