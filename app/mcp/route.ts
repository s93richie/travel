import { handleItineraryMcp } from "@/lib/itinerary-mcp";

export const dynamic="force-dynamic";
export const POST=(req:Request)=>handleItineraryMcp(req,"sites");
