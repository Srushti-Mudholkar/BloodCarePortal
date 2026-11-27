import Request from "../models/requestModel.js";
import Users from "../models/userModel.js";
import Inventory from "../models/inventoryModel.js";
import { sendRequestStatusEmail } from "../utils/emailService.js";

// CREATE REQUEST
export const createRequestController = async (req, res) => {
  try {
    const { bloodGroup, quantity, organisation, message, requestType } = req.body;

    const requester = await Users.findById(req.user.userId);
    if (!requester) {
      return res.status(404).send({ success: false, message: "User not found" });
    }

    // For donation requests (donor giving blood), blood group must match their profile
    // For "donor-need" requests (donor needing blood), any blood group is allowed
    const type = requestType || requester.role; // frontend sends "donor-need" explicitly
    if (type === "donor" && requester.bloodGroup !== bloodGroup) {
      return res.status(400).send({ success: false, message: "You can only raise a donation request with your registered blood group" });
    }

    const org = await Users.findById(organisation);
    if (!org || org.role !== "organisation") {
      return res.status(404).send({ success: false, message: "Organisation not found" });
    }

    const request = new Request({
      bloodGroup,
      quantity,
      message,
      requestType: type,
      requestedBy: requester._id,
      organisation: org._id,
    });

    await request.save();

    return res.status(201).send({
      success: true,
      message: "Request created successfully",
      request,
    });
  } catch (e) {
    return res.status(500).send({ success: false, message: "An error occurred" });
  }
};

// GET MY REQUESTS
export const getMyRequestsController = async (req, res) => {
  try {
    const requests = await Request.find({ requestedBy: req.user.userId })
      .populate("organisation", "organisationName email")
      .sort({ createdAt: -1 });
    return res.status(200).send({ success: true, requests });
  } catch (e) {
    return res.status(500).send({ success: false, message: "An error occurred" });
  }
};

// GET ORG REQUESTS
export const getOrgRequestsController = async (req, res) => {
  try {
    const requests = await Request.find({ organisation: req.user.userId })
      .populate("requestedBy", "name hospitalName email bloodGroup phone")
      .sort({ createdAt: -1 });
    return res.status(200).send({ success: true, requests });
  } catch (e) {
    return res.status(500).send({ success: false, message: "An error occurred" });
  }
};

// UPDATE REQUEST STATUS
export const updateRequestStatusController = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    const request = await Request.findById(id)
      .populate("requestedBy", "name hospitalName email bloodGroup")
      .populate("organisation", "organisationName");

    if (!request) {
      return res.status(404).send({ success: false, message: "Request not found" });
    }

    // Prevent duplicate processing — only pending requests can be approved/rejected
    if (request.status !== "pending") {
      return res.status(400).send({ success: false, message: "This request has already been processed" });
    }

    if (status === "approved") {
      // donor request = blood coming IN (donation)
      // hospital/donor-need request = blood going OUT (issued)
      const inventoryType = request.requestType === "donor" ? "in" : "out";

      // Only check available stock for outgoing blood (hospital + donor-need)
      if (inventoryType === "out") {
        const totalIn = await Inventory.aggregate([
          { $match: { organisation: request.organisation._id, bloodGroup: request.bloodGroup, inventoryType: "in" } },
          { $group: { _id: null, total: { $sum: "$quantity" } } },
        ]);
        const totalOut = await Inventory.aggregate([
          { $match: { organisation: request.organisation._id, bloodGroup: request.bloodGroup, inventoryType: "out" } },
          { $group: { _id: null, total: { $sum: "$quantity" } } },
        ]);
        const available = (totalIn[0]?.total || 0) - (totalOut[0]?.total || 0);

        if (available < request.quantity) {
          return res.status(400).send({
            success: false,
            message: `Insufficient stock. Available: ${available} units`,
          });
        }
      }

    }

    // Atomically claim the request: only one concurrent call can flip it from "pending".
    // A second click/call matches nothing and gets null.
    const claimed = await Request.findOneAndUpdate(
      { _id: id, status: "pending" },
      { status },
      { new: true }
    );
    if (!claimed) {
      return res.status(400).send({ success: false, message: "This request has already been processed" });
    }
    request.status = claimed.status;

    if (status === "approved") {
      const inventoryType = request.requestType === "donor" ? "in" : "out";
      try {
        const inventory = new Inventory({
          inventoryType,
          bloodGroup: request.bloodGroup,
          quantity: request.quantity,
          email: request.requestedBy.email,
          organisation: request.organisation._id,
          hospital: request.requestType === "hospital" ? request.requestedBy._id : null,
          donor: (request.requestType === "donor" || request.requestType === "donor-need") ? request.requestedBy._id : null,
        });
        await inventory.save();
      } catch (err) {
        // Roll back the claim so the request can be retried
        await Request.updateOne({ _id: id }, { status: "pending" });
        throw err;
      }
    }

    const name = request.requestedBy.name || request.requestedBy.hospitalName;
    await sendRequestStatusEmail({
      email: request.requestedBy.email,
      name,
      status,
      bloodGroup: request.bloodGroup,
      quantity: request.quantity,
    });

    return res.status(200).send({ success: true, message: `Request ${status}`, request });
  } catch (e) {
    return res.status(500).send({ success: false, message: "An error occurred" });
  }
};
