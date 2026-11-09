import Inventory from "../models/inventoryModel.js";
import Users from "../models/userModel.js";
import mongoose from "mongoose";
import redisClient from "../utils/redis.js";
import { sendDonationConfirmationEmail, sendBloodIssuedEmail } from "../utils/emailService.js";

// CREATE BLOOD INVENTORY (donation in / request out)
export const createInventoryController = async (req, res) => {
  try {
    const { inventoryType, bloodGroup, quantity, email, organisation } = req.body;

    // Validate donor/hospital email
    if (inventoryType === "in") {
      const donor = await Users.findOne({ email, role: "donor" });
      if (!donor) {
        return res.status(404).send({ success: false, message: "Donor not found with this email" });
      }
      // Check donor blood group matches
      if (donor.bloodGroup !== bloodGroup) {
        return res.status(400).send({
          success: false,
          message: `Donor blood group is ${donor.bloodGroup}, not ${bloodGroup}`,
        });
      }

      // Check donation cooldown — 90 days minimum between donations
      const lastDonation = await Inventory.findOne({
        donor: donor._id,
        inventoryType: "in"
      }).sort({ createdAt: -1 });

      if (lastDonation) {
        const daysSince = (Date.now() - lastDonation.createdAt) / (1000 * 60 * 60 * 24);
        if (daysSince < 90) {
          return res.status(400).send({
            success: false,
            message: `Donor must wait ${Math.ceil(90 - daysSince)} more days before donating again. Last donation was ${Math.floor(daysSince)} days ago.`
          });
        }
      }

      const inventory = new Inventory({
        inventoryType,
        bloodGroup,
        quantity,
        email,
        donor: donor._id,
        organisation: req.user.userId,
      });
      await inventory.save();
       
     if (redisClient) await redisClient.del(`availability:${req.user.userId}`);

      // Send confirmation email to donor
      const org = await Users.findById(req.user.userId);
      await sendDonationConfirmationEmail({
        donorEmail: donor.email,
        donorName: donor.name,
        bloodGroup,
        quantity,
        orgName: org?.organisationName || "BloodCare Organisation",
      });

      return res.status(201).send({ success: true, message: "Blood donated successfully", inventory });
    }

    if (inventoryType === "out") {
      // Blood out can go to a hospital OR a donor (donor-need case)
      let recipient = await Users.findOne({ email, role: "hospital" });
      let recipientType = "hospital";

      if (!recipient) {
        recipient = await Users.findOne({ email, role: "donor" });
        recipientType = "donor";
      }

      if (!recipient) {
        return res.status(404).send({ success: false, message: "No hospital or donor found with this email" });
      }

      // Check available blood
      const orgId = new mongoose.Types.ObjectId(req.user.userId);
      
      const totalIn = await Inventory.aggregate([
        { $match: { organisation: orgId, bloodGroup, inventoryType: "in" } },
        { $group: { _id: null, total: { $sum: "$quantity" } } },
      ]);
      const totalOut = await Inventory.aggregate([
        { $match: { organisation: orgId, bloodGroup, inventoryType: "out" } },
        { $group: { _id: null, total: { $sum: "$quantity" } } },
      ]);

      const available = (totalIn[0]?.total || 0) - (totalOut[0]?.total || 0);
      if (available < quantity) {
        return res.status(400).send({
          success: false,
          message: `Insufficient blood. Available: ${available} units`,
        });
      }

      const inventory = new Inventory({
        inventoryType,
        bloodGroup,
        quantity,
        email,
        hospital: recipientType === "hospital" ? recipient._id : null,
        donor: recipientType === "donor" ? recipient._id : null,
        organisation: req.user.userId,
      });
      await inventory.save();

      if (redisClient) await redisClient.del(`availability:${req.user.userId}`);

      // Send confirmation email
      const org = await Users.findById(req.user.userId);
      if (recipientType === "hospital") {
        await sendBloodIssuedEmail({
          hospitalEmail: recipient.email,
          hospitalName: recipient.hospitalName,
          bloodGroup,
          quantity,
          orgName: org?.organisationName || "BloodCare Organisation",
        });
      }

      return res.status(201).send({ success: true, message: "Blood issued successfully", inventory });
    }
  } catch (error) {
    console.log(error);
    return res.status(500).send({ success: false, message: "Error in Inventory API", error: error.message });
  }
};

// GET ALL BLOOD RECORDS FOR AN ORGANISATION
export const getInventoryController = async (req, res) => {
  try {
   
    const inventory = await Inventory.find({ organisation: req.user.userId })
      .populate("donor", "name email bloodGroup")
      .populate("hospital", "hospitalName email")
      .sort({ createdAt: -1 });

    return res.status(200).send({ success: true, message: "Inventory fetched", inventory });
  } catch (error) {
    console.log(error);
    return res.status(500).send({ success: false, message: "Error fetching inventory", error: error.message });
  }
};

// GET BLOOD GROUP AVAILABILITY (for an organisation)
export const getBloodGroupAvailabilityController = async (req, res) => {
  try {
   const cacheKey = `availability:${req.user.userId}`;

    // Check Redis cache first
    const cached = redisClient ? await redisClient.get(cacheKey) : null;
    if(cached){
      return res.status(200).send(JSON.parse(cached));
    }

    const bloodGroups = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];
    const availability = [];

    const orgObjectId = new mongoose.Types.ObjectId(req.user.userId);

    for (const group of bloodGroups) {
      const totalIn = await Inventory.aggregate([
        { $match: { organisation: orgObjectId, bloodGroup: group, inventoryType: "in" } },
        { $group: { _id: null, total: { $sum: "$quantity" } } },
      ]);
      const totalOut = await Inventory.aggregate([
        { $match: { organisation: orgObjectId, bloodGroup: group, inventoryType: "out" } },
        { $group: { _id: null, total: { $sum: "$quantity" } } },
      ]);
      availability.push({
        bloodGroup: group,
        available: (totalIn[0]?.total || 0) - (totalOut[0]?.total || 0),
      });
    }

   const result = res.status(200).send({ success: true, message: "Blood availability fetched", availability });
 
    // Store in Redis with 60 second TTl
    if (redisClient) await redisClient.setEx(cacheKey,60,JSON.stringify(result))
  } catch (error) {
    console.log(error);
    return res.status(500).send({ success: false, message: "Error fetching availability", error: error.message });
  }
};

// GET DONATION HISTORY FOR A DONOR
export const getDonorHistoryController = async (req, res) => {
  try {
    const history = await Inventory.find({ donor: req.user.userId, inventoryType: "in" })
      .populate("organisation", "organisationName email")
      .sort({ createdAt: -1 });

    return res.status(200).send({ success: true, message: "Donation history fetched", history });
  } catch (error) {
    console.log(error);
    return res.status(500).send({ success: false, message: "Error fetching history", error: error.message });
  }
};

// GET HOSPITAL BLOOD REQUEST HISTORY
export const getHospitalHistoryController = async (req, res) => {
  try {
    const history = await Inventory.find({ hospital: req.user.userId, inventoryType: "out" })
      .populate("organisation", "organisationName email")
      .sort({ createdAt: -1 });

    return res.status(200).send({ success: true, message: "Hospital history fetched", history });
  } catch (error) {
    console.log(error);
    return res.status(500).send({ success: false, message: "Error fetching history", error: error.message });
  }
};

// GET DONORS WHO HAVE DONATED TO THIS ORGANISATION
export const getOrgDonorsController = async (req, res) => {
  try {
    // Find all "in" inventory records for this org, get unique donor ids
    const records = await Inventory.find({
      organisation: req.user.userId,
      inventoryType: "in",
    }).populate("donor", "name email bloodGroup phone address");

    // deduplicate — one donor may have donated multiple times
    const seen = new Set();
    const donors = [];
    for (const r of records) {
      if (r.donor && !seen.has(r.donor._id.toString())) {
        seen.add(r.donor._id.toString());
        donors.push(r.donor);
      }
    }

    return res.status(200).send({ success: true, message: "Donors fetched", donors });
  } catch (error) {
    return res.status(500).send({ success: false, message: "Error fetching donors", error: error.message });
  }
};

// GET HOSPITALS WHO HAVE RECEIVED BLOOD FROM THIS ORGANISATION
export const getOrgHospitalsController = async (req, res) => {
  try {
    // Find all "out" inventory records for this org, get unique hospital ids
    const records = await Inventory.find({
      organisation: req.user.userId,
      inventoryType: "out",
    }).populate("hospital", "hospitalName email phone address website");

    // deduplicate — one hospital may have received blood multiple times
    const seen = new Set();
    const hospitals = [];
    for (const r of records) {
      if (r.hospital && !seen.has(r.hospital._id.toString())) {
        seen.add(r.hospital._id.toString());
        hospitals.push(r.hospital);
      }
    }

    return res.status(200).send({ success: true, message: "Hospitals fetched", hospitals });
  } catch (error) {
    return res.status(500).send({ success: false, message: "Error fetching hospitals", error: error.message });
  }
};

// GET ALL ORGANISATIONS — for donor/hospital request form dropdown
export const getOrganisationsListController = async (req, res) => {
  try {
    const organisations = await Users.find({ role: "organisation" }).select("-password").sort({ createdAt: -1 });
    return res.status(200).send({ success: true, message: "Organisations fetched", organisations });
  } catch (error) {
    return res.status(500).send({ success: false, message: "Error fetching organisations", error: error.message });
  }
};

// GET BLOOD IN REPORT — grouped by donor
export const getBloodInReportController = async (req, res) => {
  try {
    const orgId = new mongoose.Types.ObjectId(req.user.userId);

    const report = await Inventory.aggregate([
      { $match: { organisation: orgId, inventoryType: "in" } },
      {
        $group: {
          _id: { donor: "$donor", bloodGroup: "$bloodGroup" },
          totalQuantity: { $sum: "$quantity" },
          donations: { $sum: 1 },
          lastDonation: { $max: "$createdAt" }
        }
      },
      { $sort: { lastDonation: -1 } }
    ]);

    // Populate donor names
    const populatedReport = await Users.populate(report, {
      path: "_id.donor",
      select: "name email phone bloodGroup"
    });

    return res.status(200).send({ success: true, report: populatedReport });
  } catch (e) {
    console.log(e);
    return res.status(500).send({ success: false, message: "Error generating report" });
  }
};

// GET BLOOD OUT REPORT — grouped by hospital/donor
export const getBloodOutReportController = async (req, res) => {
  try {
    const orgId = new mongoose.Types.ObjectId(req.user.userId);

    const report = await Inventory.aggregate([
      { $match: { organisation: orgId, inventoryType: "out" } },
      {
        $group: {
          _id: { hospital: "$hospital", donor: "$donor", bloodGroup: "$bloodGroup" },
          totalQuantity: { $sum: "$quantity" },
          issues: { $sum: 1 },
          lastIssued: { $max: "$createdAt" }
        }
      },
      { $sort: { lastIssued: -1 } }
    ]);

    const populatedReport = await Users.populate(report, [
      { path: "_id.hospital", select: "hospitalName email phone" },
      { path: "_id.donor", select: "name email phone" }
    ]);

    return res.status(200).send({ success: true, report: populatedReport });
  } catch (e) {
    console.log(e);
    return res.status(500).send({ success: false, message: "Error generating report" });
  }
};


// ─────────────────────────────────────────────────────────────
// BLOOD AVAILABILITY ASSISTANT (agent feature)
// A user asks a natural-language question like:
//   "Do you have O+ available?"  /  "how much B- is left?"  /  "what is low?"
// The assistant extracts intent + blood group, then answers using the
// SAME availability logic (totalIn - totalOut) used elsewhere.
//
// NOTE: This is intentionally rule-based so it runs with zero external cost
// and every step is explainable. To upgrade to an LLM later, replace the
// parsing block below with a call to the model and pass it the availability
// numbers as context — the aggregation stays the same.
// ─────────────────────────────────────────────────────────────
export const askAssistantController = async (req, res) => {
  try {
    const { question } = req.body;

    if (!question || typeof question !== "string") {
      return res.status(400).send({
        success: false,
        message: "Please send a 'question' string, e.g. 'Do you have O+ available?'",
      });
    }

    const bloodGroups = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];
    const q = question.toUpperCase().replace(/\s+/g, "");

    // helper: available units for one blood group (reuses the in - out pattern)
    const orgObjectId = new mongoose.Types.ObjectId(req.user.userId);
    const availableFor = async (group) => {
      const totalIn = await Inventory.aggregate([
        { $match: { organisation: orgObjectId, bloodGroup: group, inventoryType: "in" } },
        { $group: { _id: null, total: { $sum: "$quantity" } } },
      ]);
      const totalOut = await Inventory.aggregate([
        { $match: { organisation: orgObjectId, bloodGroup: group, inventoryType: "out" } },
        { $group: { _id: null, total: { $sum: "$quantity" } } },
      ]);
      return (totalIn[0]?.total || 0) - (totalOut[0]?.total || 0);
    };

    // Intent 1: user names a specific blood group
    const foundGroup = bloodGroups.find((g) => q.includes(g));

    if (foundGroup) {
      const available = await availableFor(foundGroup);
      const answer =
        available > 0
          ? `Yes, ${available} unit(s) of ${foundGroup} are currently available.`
          : `Sorry, no ${foundGroup} is available right now. Please check back later.`;
      return res.status(200).send({
        success: true,
        intent: "check_group",
        bloodGroup: foundGroup,
        available,
        answer,
      });
    }

    // Intent 2: user asks what is low / running out
    if (q.includes("LOW") || q.includes("RUNNINGOUT") || q.includes("SHORT")) {
      const results = [];
      for (const g of bloodGroups) {
        results.push({ bloodGroup: g, available: await availableFor(g) });
      }
      const low = results.filter((r) => r.available <= 5);
      const answer = low.length
        ? `These groups are low (5 units or fewer): ${low.map((r) => `${r.bloodGroup} (${r.available})`).join(", ")}.`
        : "All blood groups have more than 5 units in stock.";
      return res.status(200).send({ success: true, intent: "check_low", results: low, answer });
    }

    // Intent 3: user asks for everything / overview
    if (q.includes("ALL") || q.includes("AVAILABLE") || q.includes("STOCK") || q.includes("INVENTORY")) {
      const results = [];
      for (const g of bloodGroups) {
        results.push({ bloodGroup: g, available: await availableFor(g) });
      }
      const answer = results.map((r) => `${r.bloodGroup}: ${r.available}`).join(", ");
      return res.status(200).send({ success: true, intent: "check_all", results, answer });
    }

    // Fallback: intent not understood
    return res.status(200).send({
      success: true,
      intent: "unknown",
      answer:
        "I can tell you blood availability. Try asking 'Do you have O+ available?', 'What is low?', or 'Show all stock'.",
    });
  } catch (e) {
    console.log(e);
    return res.status(500).send({ success: false, message: "Error in Assistant API"});
  }
};
