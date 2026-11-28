// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {Campaign} from "../src/Campaign.sol";
import {CampaignFactory} from "../src/CampaignFactory.sol";
import {MockUSDC} from "../src/mocks/MockUSDC.sol";
import {StudioReputation} from "../src/StudioReputation.sol";

/// @notice Local demo data for an Anvil node. Run it after Deploy.s.sol with the Anvil accounts unlocked.
///         It funds the demo accounts with MockUSDC, opens two campaigns and places two studio bids, based on the
///         worked example of the technical white paper (Alice 600 USDC, Bob 400 USDC, Pixel Forge bids 900).
///         Pixel Forge asks for a 10% kickoff, which pays back its 90 USDC bond at selection, and a short first
///         milestone, so the demo shows how a studio starts working before the first payment. The platform has
///         verified Pixel Forge, which shows the "Verified Studio" badge, and Lagoa Games is not verified. In Cozy
///         Harbor, Lagoa Games both deposits and bids, which the front end flags as a risk.
///         The texts behind each hash go to frontend/public/deployments/<chainId>.metadata.json (as hex bytes),
///         so the front end can show them and check them against the hashes stored on chain.
/// @dev forge script script/Seed.s.sol --rpc-url local --unlocked --sender <anvil account 0> --broadcast
contract Seed is Script {
    string internal constant MNEMONIC = "test test test test test test test test test test test junk"; // Anvil default

    uint256 internal constant USDC = 1e6;

    string internal constant META = "metadata";
    string internal metadataJson;

    address internal alice;
    address internal bob;
    address internal carol;
    address internal pixelForge;
    address internal lagoaGames;

    function run() external {
        require(block.chainid == 31337, "Seed only runs on a local Anvil node");
        alice = _account(1);
        bob = _account(2);
        carol = _account(3);
        pixelForge = _account(4);
        lagoaGames = _account(5);

        string memory deployment = vm.readFile(_path(".json"));
        CampaignFactory factory = CampaignFactory(vm.parseJsonAddress(deployment, ".factory"));
        MockUSDC usdc = MockUSDC(address(factory.usdc()));

        // Every demo account starts with 10,000 test USDC.
        vm.startBroadcast(_account(0));
        for (uint256 i; i < 6; ++i) {
            usdc.mint(_account(i), 10_000 * USDC);
        }
        vm.stopBroadcast();

        Campaign island = _create(
            factory,
            alice,
            600 * USDC,
            500 * USDC,
            _doc(
                '{"kind":"pitch","title":"Island Roguelike","genre":"Roguelike","platforms":"PC, Steam Deck",'
                '"summary":"A retro roguelike set on the beaches and dunes of Florianopolis.",'
                '"description":"Explore procedurally generated islands, fight sea creatures inspired by local folklore '
                'and unlock new boats between runs. We want pixel art, a synthwave soundtrack and runs of about 30 minutes."}'
            )
        );
        _contribute(island, bob, 400 * USDC);

        Campaign.MilestonePlan[] memory planA = new Campaign.MilestonePlan[](3);
        planA[0] = Campaign.MilestonePlan(
            _doc(
                '{"kind":"milestone","title":"Vertical slice",'
                '"criteria":"One playable island with combat, one boss and the core loop working on PC."}'
            ),
            2_000,
            15 days
        );
        planA[1] = Campaign.MilestonePlan(
            _doc(
                '{"kind":"milestone","title":"Alpha",'
                '"criteria":"Five islands, boat upgrades, save system and a build that runs on Steam Deck."}'
            ),
            3_000,
            50 days
        );
        planA[2] = Campaign.MilestonePlan(
            _doc(
                '{"kind":"milestone","title":"Release",'
                '"criteria":"Full game with 12 islands, soundtrack, achievements and the Steam page published."}'
            ),
            4_000,
            90 days
        );
        _bid(
            island,
            pixelForge,
            900 * USDC,
            1_000,
            planA,
            _doc(
                '{"kind":"proposal","studio":"Pixel Forge","team":"4 people, Florianopolis",'
                '"summary":"We shipped two pixel art roguelikes on Steam. The 10% kickoff covers our bond, and the vertical slice comes in 15 days.",'
                '"portfolio":"https://example.com/pixel-forge"}'
            )
        );

        Campaign.MilestonePlan[] memory planB = new Campaign.MilestonePlan[](4);
        planB[0] = Campaign.MilestonePlan(
            _doc('{"kind":"milestone","title":"Prototype","criteria":"Movement, combat and one enemy type."}'),
            2_250,
            20 days
        );
        planB[1] = Campaign.MilestonePlan(
            _doc('{"kind":"milestone","title":"First island","criteria":"One complete island with its boss."}'),
            2_250,
            40 days
        );
        planB[2] = Campaign.MilestonePlan(
            _doc('{"kind":"milestone","title":"Content complete","criteria":"All islands and upgrades in game."}'),
            2_250,
            60 days
        );
        planB[3] = Campaign.MilestonePlan(
            _doc('{"kind":"milestone","title":"Launch","criteria":"Polished build released on Steam."}'),
            2_250,
            80 days
        );
        _bid(
            island,
            lagoaGames,
            1_000 * USDC,
            1_000,
            planB,
            _doc(
                '{"kind":"proposal","studio":"Lagoa Games","team":"6 people, Porto Alegre",'
                '"summary":"Bigger team with a 10% kickoff to hire an artist, four smaller milestones.",'
                '"portfolio":"https://example.com/lagoa-games"}'
            )
        );

        // The platform checked Pixel Forge off chain and records the paid badge for one year.
        StudioReputation reputation = factory.reputation();
        bytes32 report = _doc(
            '{"kind":"verification","studio":"Pixel Forge",'
            '"checks":"Company registration (CNPJ) is active. The identity of both partners was confirmed. '
            'Two games published on Steam under the studio name.","checkedBy":"Questline team"}'
        );
        vm.startBroadcast(_account(0));
        reputation.setVerification(pixelForge, uint64(block.timestamp + 365 days), report);
        vm.stopBroadcast();

        Campaign farm = _create(
            factory,
            carol,
            300 * USDC,
            2_000 * USDC,
            _doc(
                '{"kind":"pitch","title":"Cozy Harbor","genre":"Farming sim","platforms":"PC, Switch",'
                '"summary":"A cozy fishing and farming game in a small harbor town.",'
                '"description":"Grow crops, restore the old pier and befriend the townsfolk. No combat, '
                'seasonal festivals and local co-op."}'
            )
        );

        // Lagoa Games also deposits in Cozy Harbor and bids on it, with a tiny first milestone. The front end flags
        // both risks, a studio that can vote for its own bid and a dispute fee that is large next to a milestone.
        _contribute(farm, lagoaGames, 200 * USDC);
        Campaign.MilestonePlan[] memory planC = new Campaign.MilestonePlan[](3);
        planC[0] = Campaign.MilestonePlan(
            _doc('{"kind":"milestone","title":"Concept art","criteria":"Ten concept pieces for the town and its people."}'),
            400,
            10 days
        );
        planC[1] = Campaign.MilestonePlan(
            _doc('{"kind":"milestone","title":"Playable demo","criteria":"One season of farming and fishing, playable on PC."}'),
            4_600,
            60 days
        );
        planC[2] = Campaign.MilestonePlan(
            _doc('{"kind":"milestone","title":"Release","criteria":"Four seasons, local co-op and the Switch build."}'),
            5_000,
            120 days
        );
        _bid(
            farm,
            lagoaGames,
            1_800 * USDC,
            0,
            planC,
            _doc(
                '{"kind":"proposal","studio":"Lagoa Games","team":"6 people, Porto Alegre",'
                '"summary":"We love cozy games and invested in this campaign ourselves.",'
                '"portfolio":"https://example.com/lagoa-games"}'
            )
        );

        vm.writeJson(metadataJson, _path(".metadata.json"));
        console2.log("Island Roguelike", address(island));
        console2.log("Cozy Harbor     ", address(farm));
    }

    // ------------------------------------------------------------------ helpers

    function _create(CampaignFactory factory, address initiator, uint256 deposit, uint256 minGoal, bytes32 pitchHash)
        internal
        returns (Campaign c)
    {
        vm.startBroadcast(initiator);
        factory.usdc().approve(address(factory), deposit);
        c = Campaign(
            factory.createCampaign(
                CampaignFactory.CampaignParams({
                    pitchHash: pitchHash,
                    minGoal: minGoal,
                    initialDeposit: deposit,
                    fundingDuration: 3 days,
                    votingDuration: 2 days,
                    reviewWindow: 7 days
                })
            )
        );
        vm.stopBroadcast();
    }

    function _contribute(Campaign c, address investor, uint256 amount) internal {
        vm.startBroadcast(investor);
        c.usdc().approve(address(c), amount);
        c.contribute(amount);
        vm.stopBroadcast();
    }

    function _bid(
        Campaign c,
        address studio,
        uint256 bidPrice,
        uint16 kickoffBps,
        Campaign.MilestonePlan[] memory plan,
        bytes32 proposalHash
    ) internal {
        vm.startBroadcast(studio);
        c.usdc().approve(address(c), bidPrice / 10);
        c.submitBid(bidPrice, kickoffBps, plan, proposalHash);
        vm.stopBroadcast();
    }

    /// @dev Hashes a document the same way the front end does (keccak256 of the UTF-8 text) and records it.
    ///      The text is stored as hex bytes, because Foundry would otherwise parse it as JSON and change it.
    function _doc(string memory text) internal returns (bytes32 hash) {
        hash = keccak256(bytes(text));
        metadataJson = vm.serializeBytes(META, vm.toString(hash), bytes(text));
    }

    function _account(uint256 index) internal returns (address) {
        return vm.addr(vm.deriveKey(MNEMONIC, uint32(index)));
    }

    function _path(string memory suffix) internal view returns (string memory) {
        return string.concat(vm.projectRoot(), "/../frontend/public/deployments/", vm.toString(block.chainid), suffix);
    }
}
