class Graph:

    def __init__(self):
        # {stop_id: {neighbor_stop_id: distance_km}}
        self.adjacency = {}

    def clear(self):
        self.adjacency = {}

    def has_vertex(self, stop_id):
        return stop_id in self.adjacency

    def add_vertex(self, stop_id):
        if stop_id not in self.adjacency:
            self.adjacency[stop_id] = {}

    def remove_vertex(self, stop_id):
        if stop_id not in self.adjacency:
            return False
        for neighbor_id in list(self.adjacency[stop_id]):
            del self.adjacency[neighbor_id][stop_id]
        del self.adjacency[stop_id]
        return True

    def has_edge(self, stop_a_id, stop_b_id):
        return stop_b_id in self.adjacency.get(stop_a_id, {})

    def add_edge(self, stop_a_id, stop_b_id, distance_km):
        if stop_a_id == stop_b_id:
            raise ValueError("A stop cannot be connected to itself.")
        if stop_a_id not in self.adjacency or stop_b_id not in self.adjacency:
            raise ValueError("Both stops must exist in the graph.")
        self.adjacency[stop_a_id][stop_b_id] = distance_km
        self.adjacency[stop_b_id][stop_a_id] = distance_km

    def remove_edge(self, stop_a_id, stop_b_id):
        if not self.has_edge(stop_a_id, stop_b_id):
            return False
        del self.adjacency[stop_a_id][stop_b_id]
        del self.adjacency[stop_b_id][stop_a_id]
        return True

    def get_distance(self, stop_a_id, stop_b_id):
        return self.adjacency.get(stop_a_id, {}).get(stop_b_id)

    def neighbors(self, stop_id):
        return dict(self.adjacency.get(stop_id, {}))

class Node:

    def __init__(self, value):
        self.value = value
        self.next = None

class LinkedList:

    def __init__(self):
        self.head = None
        self.size = 0

    def __len__(self):
        return self.size

    def __iter__(self):
        current = self.head
        while current is not None:
            yield current.value
            current = current.next

    def append(self, value):
        new_node = Node(value)
        if self.head is None:
            self.head = new_node
        else:
            current = self.head
            while current.next is not None:
                current = current.next
            current.next = new_node
        self.size += 1

    def remove(self, value):
        previous = None
        current = self.head
        while current is not None:
            if current.value == value:
                if previous is None:
                    self.head = current.next
                else:
                    previous.next = current.next
                self.size -= 1
                return True
            previous = current
            current = current.next
        return False

    def contains(self, value):
        return any(item == value for item in self)

    def get(self, index):
        if index < 0 or index >= self.size:
            return None
        current = self.head
        for _ in range(index):
            current = current.next
        return current.value

    def to_list(self):
        return list(self)

    @classmethod
    def from_list(cls, values):
        linked_list = cls()
        for value in values:
            linked_list.append(value)
        return linked_list

class Stack:

    def __init__(self):
        self._items = []

    def push(self, item):
        self._items.append(item)

    def pop(self):
        if not self._items:
            return None
        return self._items.pop()

    def peek(self):
        if not self._items:
            return None
        return self._items[-1]

    def is_empty(self):
        return len(self._items) == 0

    def size(self):
        return len(self._items)

    def clear(self):
        self._items = []
