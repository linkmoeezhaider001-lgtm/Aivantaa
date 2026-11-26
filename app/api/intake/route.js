import { NextResponse } from "next/server";
import { Client, Databases, ID } from "node-appwrite";

export async function POST(req) {
  try {
    const body = await req.json();
    const { records, clientInfo, clientId: existingClientId } = body;

    if (!records || !Array.isArray(records)) {
      return NextResponse.json(
        { success: false, error: "Invalid payload format: missing records array." },
        { status: 400 }
      );
    }

    const {
      APPWRITE_ENDPOINT,
      APPWRITE_PROJECT_ID,
      APPWRITE_API_KEY,
      APPWRITE_DATABASE_ID,
      APPWRITE_CLIENTS_TABLE_ID,
      APPWRITE_LEADS_TABLE_ID,
    } = process.env;

    if (!APPWRITE_ENDPOINT || !APPWRITE_PROJECT_ID || !APPWRITE_API_KEY) {
      throw new Error("Missing Appwrite connection environment variables.");
    }
    if (!APPWRITE_DATABASE_ID || !APPWRITE_LEADS_TABLE_ID) {
      throw new Error("Missing APPWRITE_DATABASE_ID or APPWRITE_LEADS_TABLE_ID.");
    }

    const client = new Client()
      .setEndpoint(APPWRITE_ENDPOINT)
      .setProject(APPWRITE_PROJECT_ID)
      .setKey(APPWRITE_API_KEY);

    const databases = new Databases(client);

    // 1. On Batch 1, create the parent MedSpa record in the Clients table
    let resolvedClientId = existingClientId || "";

  if (!resolvedClientId && clientInfo && APPWRITE_CLIENTS_TABLE_ID) {
        const clientDoc = await databases.createDocument(
          APPWRITE_DATABASE_ID,
          APPWRITE_CLIENTS_TABLE_ID,
          ID.unique(),
          {
            Name: String(clientInfo.practice_name || "").trim(),
            Email: String(clientInfo.owner_email || "").trim(),
            Phone: String(clientInfo.owner_phone || "").trim(),
            CRM: String(clientInfo.crm_type || "Other").trim(),
            average_ltv: parseFloat(clientInfo.avg_ltv) || 0,
            dormant_leads_count: parseInt(clientInfo.lead_count, 10) || 0,
          }
        );
        resolvedClientId = clientDoc.$id;
      }

    // 2. Insert the batch of CSV leads into the Leads table using your exact columns
    const insertPromises = records.map((record) => {
      return databases.createDocument(
        APPWRITE_DATABASE_ID,
        APPWRITE_LEADS_TABLE_ID,
        ID.unique(),
        {
          ClientID: resolvedClientId,
          Name: String(record.Name || "").trim(),
          Email: String(record.Email || "").trim(),
          Phone: String(record.Phone || "").trim(),
          raw_data: typeof record.raw_data === "string"
            ? record.raw_data
            : JSON.stringify(record.raw_data || {}),
        }
      );
    });

    const results = await Promise.all(insertPromises);

    return NextResponse.json(
      {
        success: true,
        clientId: resolvedClientId,
        message: `Batch of ${results.length} leads inserted`,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Intake Route Error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Server Error" },
      { status: 500 }
    );
  }
}