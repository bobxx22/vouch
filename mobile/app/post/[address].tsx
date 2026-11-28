import { useLocalSearchParams } from 'expo-router'

import { PostScreen } from '@/features/post/post-screen'

export default function PostRoute() {
  const { address } = useLocalSearchParams<{ address: string }>()
  return <PostScreen address={address} />
}
