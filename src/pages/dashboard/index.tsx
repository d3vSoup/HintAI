import { useCallback, useEffect, useState } from "react";
import { PluelyApiSetup, Usage } from "./components";
import { PageLayout } from "@/layouts";
import { getAllConversations } from "@/lib";
import moment from "moment";

const Dashboard = () => {
  const [activityData, setActivityData] = useState<
    { date: string; requests: number }[]
  >([]);
  const [totalMessages, setTotalMessages] = useState(0);
  const [loadingActivity, setLoadingActivity] = useState(false);

  const fetchLocalActivity = useCallback(async () => {
    setLoadingActivity(true);
    try {
      const conversations = await getAllConversations();
      const countsByDate = new Map<string, number>();
      let messageCount = 0;

      for (const conv of conversations) {
        for (const msg of conv.messages) {
          messageCount += 1;
          if (msg.role === "user") {
            const dateKey = moment(msg.timestamp).format("YYYY-MM-DD");
            countsByDate.set(dateKey, (countsByDate.get(dateKey) || 0) + 1);
          }
        }
      }

      const sorted = Array.from(countsByDate.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, requests]) => ({ date, requests }));

      setActivityData(sorted);
      setTotalMessages(messageCount);
    } catch (error) {
      console.debug("Failed to load local usage stats:", error);
      setActivityData([]);
      setTotalMessages(0);
    } finally {
      setLoadingActivity(false);
    }
  }, []);

  useEffect(() => {
    fetchLocalActivity();
  }, [fetchLocalActivity]);

  return (
    <PageLayout
      title="Dashboard"
      description="Local Pluely workspace powered by your own Gemini API key. Everything runs privately on your machine."
    >
      <PluelyApiSetup />

      <Usage
        loading={loadingActivity}
        onRefresh={fetchLocalActivity}
        data={activityData}
        totalTokens={totalMessages}
      />
    </PageLayout>
  );
};

export default Dashboard;
